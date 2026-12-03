#!/usr/bin/env bun
/**
 * Syncs Pi's ~/.pi/agent/models.json inside agentvm with:
 *  1. Amazon Bedrock ZDR custom model definitions (global.amazon.ergo-1.0, plus built-in Nova 2 Lite & Sonnet 4.6).
 *  2. All tool-capable local LLMs exposed by the Mac's LM Studio allowlist proxy (http://127.0.0.1:11234/api/v1/models).
 *
 * Standing LM Studio display-name rule: `<model>_<mem>gb_<tag>` (model, binary GiB footprint, short identifier).
 * Preserves previously synced LM Studio models if the Mac reverse tunnel is temporarily offline.
 * Writes models.json only when content changes; clears ~/.t3/caches/pi.json on change and restarts t3code with --reload-t3.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

interface ProxyModel {
  key: string;
  display_name?: string;
  size_bytes?: number | null;
  params_string?: string | null;
  quantization?: string | null;
  max_context_length?: number | null;
  target_context_length?: number | null;
  capabilities?: {
    vision?: boolean;
    trained_for_tool_use?: boolean;
    reasoning?: boolean;
    reasoning_options?: string[];
  };
  has_vision_adapter?: boolean;
}

type ThinkingLevel = "off" | "minimal" | "low" | "medium" | "high" | "xhigh";

interface PiModelEntry {
  id: string;
  name: string;
  api?: string;
  reasoning: boolean;
  input: Array<"text" | "image">;
  cost: { input: number; output: number; cacheRead: number; cacheWrite: number };
  contextWindow: number;
  maxTokens: number;
  thinkingLevelMap?: Partial<Record<ThinkingLevel, string | null>>;
  samplingParamsByThinkingLevel?: Partial<Record<ThinkingLevel, Record<string, unknown>>>;
}

// On/off LM Studio reasoning models ignore graded `reasoning_effort` and default to uncapped `xhigh`
// (2k-4.6k <think> tokens/turn). Cap local levels via LM Studio's `thinking_budget_tokens` per model
// so Pi's global `thinkingBudgets` (shared with Amazon Bedrock) stay untouched.
const LOCAL_THINKING_BUDGETS: Record<"minimal" | "low" | "medium" | "high", number> = {
  minimal: 256,
  low: 512,
  medium: 1536,
  high: 4096,
};

const HOME = os.homedir();
const PI_AGENT_DIR = path.join(HOME, ".pi", "agent");
const MODELS_PATH = path.join(PI_AGENT_DIR, "models.json");
const T3_PI_CACHE_PATH = path.join(HOME, ".t3", "caches", "pi.json");
const LMSTUDIO_BASE = (process.env.AGENTVM_LMSTUDIO_URL ?? "http://127.0.0.1:11234").replace(/\/+$/, "");
const LOCAL_CONTEXT_CAP = Number.parseInt(process.env.AGENTVM_LMSTUDIO_CONTEXT_LENGTH ?? "131072", 10) || 131072;
const ERGO_MODEL_ID = process.env.AGENTVM_MODEL_ERGO ?? "global.amazon.ergo-1.0";
const RELOAD_T3 = process.argv.includes("--reload-t3");
const LOCAL_ONLY = process.argv.includes("--local-only");

const VENDOR_PREFIXES = new Set([
  "huihui",
  "nvidia",
  "meta",
  "google",
  "microsoft",
  "alibaba",
  "zai",
  "unsloth",
  "bartowski",
  "mradermacher",
  "mlx",
  "lmstudio",
]);

const NOISE_TOKENS = new Set([
  "mlx",
  "gguf",
  "kquant",
  "fp16",
  "bf16",
  "fp8",
  "mxfp4",
  "imatrix",
  "qat",
  "instruct",
  "it",
  "chat",
  "base",
  "next",
  "optimized",
  "quality",
  "model",
  "llm",
  "preview",
  "latest",
  "community",
  "k",
  "m",
  "s",
  "l",
  "0",
]);

const TAG_ALIASES: Record<string, string> = {
  coder: "coder",
  code: "coder",
  heretic: "heretic",
  mtplx: "mtplx",
  abliterated: "ablit",
  uncensored: "unc",
  cracked: "cracked",
  thinking: "think",
  reasoning: "think",
  flash: "flash",
  lightning: "fast",
  vision: "vis",
  vl: "vis",
  distill: "distill",
};

const TAG_PRIORITY = [
  "coder",
  "heretic",
  "mtplx",
  "cracked",
  "think",
  "flash",
  "fast",
  "glimmer",
  "math",
  "vis",
  "mini",
  "lite",
  "nano",
  "tiny",
  "ablit",
  "unc",
  "distill",
];

function isNoiseToken(tok: string): boolean {
  if (!tok || NOISE_TOKENS.has(tok)) return true;
  if (/^\d+(\.\d+)?[bm]$/.test(tok)) return true;
  if (/^a\d+(\.\d+)?[bm]$/.test(tok)) return true;
  if (/^\d+x\d+[bm]$/.test(tok)) return true;
  if (/^\d+(\.\d+)?gb$/.test(tok)) return true;
  if (/^o?q\d[a-z0-9]*$/.test(tok)) return true;
  if (/^\d+bit$/.test(tok)) return true;
  if (/^\d+(\.\d+)?bpw$/.test(tok)) return true;
  if (/^(?:v\d+|\d{4}|\d+)$/.test(tok)) return true;
  return false;
}

function formatMemTag(sizeBytes: number | null | undefined, fallbackText: string): string | null {
  if (typeof sizeBytes === "number" && sizeBytes > 0) {
    const gib = sizeBytes / 1024 ** 3;
    if (gib >= 1) return `${Math.round(gib)}gb`;
    return `${Math.max(1, Math.round(sizeBytes / 1024 ** 2))}mb`;
  }
  const match = fallbackText.toLowerCase().match(/\b(\d+)\s*gb\b/);
  return match ? `${match[1]}gb` : null;
}

function formatShortModelName(m: ProxyModel): { name: string; fallbackSuffix?: string } {
  const baseKey = m.key.includes("/") ? m.key.slice(m.key.lastIndexOf("/") + 1) : m.key;
  const rawTokens = baseKey
    .toLowerCase()
    .split(/[-_@\s]+/)
    .filter(Boolean);

  while (rawTokens.length > 1 && VENDOR_PREFIXES.has(rawTokens[0])) {
    rawTokens.shift();
  }

  let model = rawTokens.shift() ?? baseKey.toLowerCase();
  if (
    rawTokens.length > 0 &&
    !/\d/.test(model) &&
    /^(?:\d+(?:\.\d+)?|r\d+|v\d+(?:\.\d+)?|oss)$/.test(rawTokens[0])
  ) {
    model = `${model}${rawTokens.shift()}`;
  }

  const mem = formatMemTag(m.size_bytes, `${m.key} ${m.display_name ?? ""}`);

  const meaningful: string[] = [];
  for (const raw of rawTokens) {
    if (isNoiseToken(raw)) continue;
    const mapped = TAG_ALIASES[raw] ?? raw;
    if (!meaningful.includes(mapped)) meaningful.push(mapped);
  }

  let tag: string | undefined;
  for (const preferred of TAG_PRIORITY) {
    if (meaningful.includes(preferred)) {
      tag = preferred;
      break;
    }
  }
  if (!tag && meaningful.length > 0) {
    tag = meaningful[0].slice(0, 10);
  }
  if (!tag) {
    if (m.capabilities?.vision ?? m.has_vision_adapter) tag = "vis";
    else if (m.capabilities?.reasoning) tag = "think";
  }

  const parts = [model, mem, tag].filter((p): p is string => Boolean(p));
  const secondary = meaningful.find((t) => t !== tag);
  const quant = m.quantization?.toLowerCase().replace(/[^a-z0-9]/g, "");
  return { name: parts.join("_"), fallbackSuffix: secondary || quant || undefined };
}

/**
 * LM Studio's chat completions endpoint accepts OpenAI `reasoning_effort` (`none` turns thinking off;
 * `minimal` logs a warning and maps to `low`), plus `thinking_budget_tokens` (llama.cpp `--reasoning-budget`).
 * For on/off-only models, graded levels are driven by `thinking_budget_tokens` in `samplingParamsByThinkingLevel`,
 * with `xhigh` explicitly clearing the budget (`null`) when uncapped reasoning is wanted.
 */
function thinkingConfigFor(
  options: string[] | undefined,
  assumeToggleable = false,
): Pick<PiModelEntry, "thinkingLevelMap" | "samplingParamsByThinkingLevel"> {
  const opts = options ?? [];
  const canTurnOff = assumeToggleable || opts.length === 0 || opts.includes("off");
  const hasFullNativeGraded = (["low", "medium", "high"] as const).every((level) => opts.includes(level));

  const thinkingLevelMap: PiModelEntry["thinkingLevelMap"] = {
    off: canTurnOff ? "none" : null,
    minimal: "low",
    ...(!hasFullNativeGraded || opts.includes("xhigh") ? { xhigh: "xhigh" } : {}),
  };

  const samplingParamsByThinkingLevel: PiModelEntry["samplingParamsByThinkingLevel"] = hasFullNativeGraded
    ? {
        minimal: { thinking_budget_tokens: LOCAL_THINKING_BUDGETS.minimal },
      }
    : {
        minimal: { thinking_budget_tokens: LOCAL_THINKING_BUDGETS.minimal },
        low: { thinking_budget_tokens: LOCAL_THINKING_BUDGETS.low },
        medium: { thinking_budget_tokens: LOCAL_THINKING_BUDGETS.medium },
        high: { thinking_budget_tokens: LOCAL_THINKING_BUDGETS.high },
        xhigh: { thinking_budget_tokens: null },
      };

  return { thinkingLevelMap, samplingParamsByThinkingLevel };
}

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
    name: "lm_active",
    reasoning: true,
    input: ["text", "image"],
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    contextWindow: LOCAL_CONTEXT_CAP,
    maxTokens: Math.min(16384, Math.max(4096, Math.floor(LOCAL_CONTEXT_CAP / 4))),
    ...thinkingConfigFor(undefined, true),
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

    const draft: Array<{ entry: PiModelEntry; fallbackSuffix?: string }> = [];
    for (const m of raw) {
      if (!m || typeof m.key !== "string" || !m.key) continue;
      const isActive = m.key === "active";
      const rawCtx =
        typeof m.max_context_length === "number" && m.max_context_length > 0
          ? m.max_context_length
          : LOCAL_CONTEXT_CAP;
      const targetCtx =
        typeof m.target_context_length === "number" && m.target_context_length > 0
          ? m.target_context_length
          : null;
      // Match the Mac proxy's per-model JIT context window (e.g. 64k for dense >=20B, 128k for MoE/small)
      // so Pi compacts before LM Studio overflows KV cache or drifts into multi-minute prefills.
      const ctx = targetCtx ?? (isActive ? LOCAL_CONTEXT_CAP : Math.min(rawCtx, LOCAL_CONTEXT_CAP));
      const vision = isActive ? true : Boolean(m.capabilities?.vision ?? m.has_vision_adapter);
      const reasoning = isActive ? true : Boolean(m.capabilities?.reasoning ?? true);
      const formatted = isActive ? { name: "lm_active" } : formatShortModelName(m);
      const thinkingConfig = reasoning ? thinkingConfigFor(m.capabilities?.reasoning_options, isActive) : {};
      draft.push({
        fallbackSuffix: formatted.fallbackSuffix,
        entry: {
          id: m.key,
          name: formatted.name,
          reasoning,
          input: vision ? ["text", "image"] : ["text"],
          cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
          contextWindow: ctx,
          maxTokens: Math.min(16384, Math.max(4096, Math.floor(ctx / 4))),
          ...thinkingConfig,
        },
      });
    }

    const nameCounts = new Map<string, number>();
    for (const item of draft) {
      nameCounts.set(item.entry.name, (nameCounts.get(item.entry.name) ?? 0) + 1);
    }
    const seen = new Set<string>();
    const out: PiModelEntry[] = [];
    for (const item of draft) {
      let name = item.entry.name;
      if ((nameCounts.get(name) ?? 0) > 1 && item.fallbackSuffix) {
        name = `${name}_${item.fallbackSuffix}`;
      }
      if (seen.has(name)) {
        let i = 2;
        while (seen.has(`${name}_${i}`)) i++;
        name = `${name}_${i}`;
      }
      seen.add(name);
      item.entry.name = name;
      out.push(item.entry);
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

  const providers: Record<string, unknown> = {
    ...(LOCAL_ONLY
      ? {}
      : {
          "amazon-bedrock": {
            models: [
              {
                id: ERGO_MODEL_ID,
                name: "ergo",
                api: "bedrock-converse-stream",
                reasoning: true,
                input: ["text"],
                cost: { input: 1, output: 3, cacheRead: 0.25, cacheWrite: 0 },
                contextWindow: 1048568,
                maxTokens: 65536,
              },
            ],
          },
        }),
    lmstudio: {
      name: "Local MLX / LM Studio (Mac)",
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
  };

  const config = {
    $schema: "https://pi.dev/schemas/models.schema.json",
    providers,
  };

  mkdirSync(PI_AGENT_DIR, { recursive: true });
  const nextJson = `${JSON.stringify(config, null, 2)}\n`;
  const prevJson = existsSync(MODELS_PATH) ? readFileSync(MODELS_PATH, "utf8") : "";
  const changed = nextJson !== prevJson;

  if (changed) {
    const tmpPath = `${MODELS_PATH}.tmp.${process.pid}`;
    writeFileSync(tmpPath, nextJson, "utf8");
    renameSync(tmpPath, MODELS_PATH);
    rmSync(T3_PI_CACHE_PATH, { force: true });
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
