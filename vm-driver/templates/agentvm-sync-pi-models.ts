#!/usr/bin/env bun
/**
 * Syncs Pi's ~/.pi/agent/models.json inside agentvm with:
 *  1. Amazon Bedrock ZDR custom model definitions (global.amazon.ergo-1.0, plus built-in Nova 2 Lite & Sonnet 4.6).
 *  2. All tool-capable local LLMs exposed by the Mac's LM Studio allowlist proxy (http://127.0.0.1:11234/api/v1/models).
 *
 * Preserves previously synced LM Studio models if the Mac reverse tunnel is temporarily offline.
 * Writes models.json only when content changes; pass --reload-t3 to restart t3code.service when changed.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

interface ProxyModel {
  key: string;
  display_name?: string;
  max_context_length?: number | null;
  capabilities?: {
    vision?: boolean;
    trained_for_tool_use?: boolean;
    reasoning?: boolean;
  };
  has_vision_adapter?: boolean;
}

interface PiModelEntry {
  id: string;
  name: string;
  api?: string;
  reasoning: boolean;
  input: Array<"text" | "image">;
  cost: { input: number; output: number; cacheRead: number; cacheWrite: number };
  contextWindow: number;
  maxTokens: number;
}

const HOME = os.homedir();
const PI_AGENT_DIR = path.join(HOME, ".pi", "agent");
const MODELS_PATH = path.join(PI_AGENT_DIR, "models.json");
const LMSTUDIO_BASE = (process.env.AGENTVM_LMSTUDIO_URL ?? "http://127.0.0.1:11234").replace(/\/+$/, "");
const LOCAL_CONTEXT_CAP = Number.parseInt(process.env.AGENTVM_LMSTUDIO_CONTEXT_LENGTH ?? "65536", 10) || 65536;
const ERGO_MODEL_ID = process.env.AGENTVM_MODEL_ERGO ?? "global.amazon.ergo-1.0";
const RELOAD_T3 = process.argv.includes("--reload-t3");

function readExistingLmStudioModels(): PiModelEntry[] {
  if (!existsSync(MODELS_PATH)) return [];
  try {
    const parsed = JSON.parse(readFileSync(MODELS_PATH, "utf8")) as {
      providers?: { lmstudio?: { models?: PiModelEntry[] } };
    };
    const existing = parsed.providers?.lmstudio?.models;
    return Array.isArray(existing) ? existing : [];
  } catch {
    return [];
  }
}

function defaultActiveModel(): PiModelEntry {
  return {
    id: "active",
    name: "LM Studio — Active Model (Mac)",
    reasoning: true,
    input: ["text", "image"],
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    contextWindow: LOCAL_CONTEXT_CAP,
    maxTokens: Math.min(16384, Math.max(4096, Math.floor(LOCAL_CONTEXT_CAP / 4))),
  };
}

async function fetchLmStudioModels(): Promise<{ ok: boolean; models: PiModelEntry[] }> {
  try {
    const res = await fetch(`${LMSTUDIO_BASE}/api/v1/models`, {
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return { ok: false, models: [] };
    const payload = (await res.json()) as { models?: ProxyModel[] };
    const raw = Array.isArray(payload.models) ? payload.models : [];

    const out: PiModelEntry[] = [];
    for (const m of raw) {
      if (!m || typeof m.key !== "string" || !m.key) continue;
      const isActive = m.key === "active";
      const rawCtx =
        typeof m.max_context_length === "number" && m.max_context_length > 0
          ? m.max_context_length
          : LOCAL_CONTEXT_CAP;
      // Match the Mac proxy's JIT context window so Pi compacts before LM Studio overflows KV cache.
      const ctx = isActive ? LOCAL_CONTEXT_CAP : Math.min(rawCtx, LOCAL_CONTEXT_CAP);
      const vision = isActive ? true : Boolean(m.capabilities?.vision ?? m.has_vision_adapter);
      const reasoning = isActive ? true : Boolean(m.capabilities?.reasoning ?? true);
      out.push({
        id: m.key,
        name: isActive ? "LM Studio — Active Model (Mac)" : m.display_name || m.key,
        reasoning,
        input: vision ? ["text", "image"] : ["text"],
        cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
        contextWindow: ctx,
        maxTokens: Math.min(16384, Math.max(4096, Math.floor(ctx / 4))),
      });
    }
    if (!out.some((m) => m.id === "active")) {
      out.unshift(defaultActiveModel());
    }
    return { ok: true, models: out };
  } catch {
    return { ok: false, models: [] };
  }
}

async function main() {
  const fetched = await fetchLmStudioModels();
  const lmModels = fetched.ok
    ? fetched.models
    : readExistingLmStudioModels().length > 0
      ? readExistingLmStudioModels()
      : [defaultActiveModel()];

  const config = {
    $schema: "https://pi.dev/schemas/models.schema.json",
    providers: {
      "amazon-bedrock": {
        models: [
          {
            id: ERGO_MODEL_ID,
            name: "Amazon Ergo (ZDR, Text)",
            api: "bedrock-converse-stream",
            reasoning: true,
            input: ["text"],
            cost: { input: 1, output: 3, cacheRead: 0.25, cacheWrite: 0 },
            contextWindow: 1048568,
            maxTokens: 65536,
          },
        ],
      },
      lmstudio: {
        name: "LM Studio (Mac)",
        baseUrl: `${LMSTUDIO_BASE}/v1`,
        api: "openai-completions",
        apiKey: "lm-studio",
        compat: {
          supportsStore: false,
          supportsDeveloperRole: false,
          maxTokensField: "max_tokens",
          supportsUsageInStreaming: true,
        },
        models: lmModels,
      },
    },
  };

  mkdirSync(PI_AGENT_DIR, { recursive: true });
  const nextJson = `${JSON.stringify(config, null, 2)}\n`;
  const prevJson = existsSync(MODELS_PATH) ? readFileSync(MODELS_PATH, "utf8") : "";
  const changed = nextJson !== prevJson;

  if (changed) {
    const tmpPath = `${MODELS_PATH}.tmp.${process.pid}`;
    writeFileSync(tmpPath, nextJson, "utf8");
    renameSync(tmpPath, MODELS_PATH);
  }

  const status = fetched.ok ? `synced ${lmModels.length} lmstudio entries` : "proxy offline; kept existing lmstudio entries";
  console.log(`agentvm-sync-pi-models: ${changed ? "updated" : "unchanged"} ${MODELS_PATH} (${status})`);

  if (changed && RELOAD_T3) {
    Bun.spawnSync(["systemctl", "--user", "restart", "t3code.service"], {
      stdout: "inherit",
      stderr: "inherit",
    });
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
