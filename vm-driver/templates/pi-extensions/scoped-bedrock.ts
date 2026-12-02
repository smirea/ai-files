import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { getBuiltinModels } from "@earendil-works/pi-ai/providers/all";

const PROVIDER_ID = "amazon-bedrock";

const SHORT_NAMES: Record<string, string> = {
  "global.amazon.ergo-1.0": "ergo",
  "global.amazon.nova-2-lite-v1:0": "nova2_lite",
  "global.anthropic.claude-sonnet-4-6": "sonnet4.6",
};

function readJson(path: string): any {
  if (!existsSync(path)) return undefined;
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return undefined;
  }
}

export default function (pi: ExtensionAPI) {
  const agentDir = process.env.PI_CODING_AGENT_DIR || join(homedir(), ".pi", "agent");
  const settings = readJson(join(agentDir, "settings.json"));
  const enabled: string[] = Array.isArray(settings?.enabledModels) ? settings.enabledModels : [];
  const prefix = `${PROVIDER_ID}/`;
  const allowedIds = enabled
    .filter((entry) => typeof entry === "string" && entry.startsWith(prefix) && !entry.includes("*"))
    .map((entry) => entry.slice(prefix.length));

  if (allowedIds.length === 0) return;

  const catalog = new Map<string, any>();
  for (const model of getBuiltinModels(PROVIDER_ID)) {
    catalog.set(model.id, model);
  }
  const store = readJson(join(agentDir, "models-store.json"));
  for (const model of store?.[PROVIDER_ID]?.models ?? []) {
    if (model?.id) catalog.set(model.id, model);
  }
  const custom = readJson(join(agentDir, "models.json"));
  for (const model of custom?.providers?.[PROVIDER_ID]?.models ?? []) {
    if (model?.id) catalog.set(model.id, { ...(catalog.get(model.id) ?? {}), ...model });
  }

  const models = allowedIds
    .map((id) => {
      const m = catalog.get(id);
      if (!m) return undefined;
      return SHORT_NAMES[id] ? { ...m, name: SHORT_NAMES[id] } : m;
    })
    .filter(Boolean);
  if (models.length === 0) return;

  // Replacing amazon-bedrock's model list via registerProvider hides the ~200
  // catalog models blocked by our scoped IAM policy while preserving built-in
  // Bedrock auth and streaming.
  pi.registerProvider(PROVIDER_ID, { models });
}
