#!/usr/bin/env bun
/**
 * Allowlisting localhost multi-engine proxy on the Mac host for Pi / T3 Code (Mac + agentvm).
 *
 * agentvm connects over an SSH reverse tunnel (-R 127.0.0.1:11234); Mac Pi connects directly.
 * Routes every local model to its fastest native backend on Apple Silicon:
 *  - `mlx-serve` (:11235, managed JIT + idle TTL): models in ~/models/ (e.g. Qwen3.8-Flash-Next with
 *    --lm-head-mxfp8 + 8 GB prefix cache + SSD tier, Inkling-2-Mini with native inkling2 Metal plugin).
 *  - `omlx` (:11236, managed JIT + idle TTL): MXFP4 Qwen3.5/3.6 models (Ornith-1.5-35B-A3B, +19%
 *    prefill/decode over LM Studio + unlocked clean reasoning_effort:"none" + 8 GB hot prefix cache).
 *  - `lmstudio` (:1234, optional): remaining tool-capable LM Studio models via `lms load`.
 *
 * Dedicated-Mac co-residency: tracks estimated resident GiB against AGENTVM_LOCAL_MEM_BUDGET_GIB (98 GiB),
 * so Qwen3.8-Flash-Next (70 GiB, mlx-serve) + Ornith-1.5-35B (19 GiB, oMLX) = 89 GiB stay co-resident
 * simultaneously with zero reload overhead; LRU idle backends are evicted only when a load exceeds budget.
 */
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  watch,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";

type BackendKind = "mlx-serve" | "omlx" | "lmstudio";

interface RawLmStudioInstance {
  id?: string;
  config?: {
    context_length?: number;
  };
}

interface RawLmStudioModel {
  type?: string;
  key?: string;
  display_name?: string;
  architecture?: string | null;
  size_bytes?: number | null;
  params_string?: string | null;
  quantization?: {
    name?: string | null;
    bits_per_weight?: number | null;
  } | null;
  max_context_length?: number | null;
  has_vision_adapter?: boolean;
  capabilities?: {
    vision?: boolean;
    trained_for_tool_use?: boolean;
    reasoning?: { allowed_options?: unknown } | boolean | null;
  };
  loaded_instances?: RawLmStudioInstance[];
}

interface SanitizedModel {
  type: "llm";
  key: string;
  display_name: string;
  backend: BackendKind;
  local_path?: string;
  estimated_mem_gib: number;
  architecture: string | null;
  size_bytes: number | null;
  params_string: string | null;
  quantization: string | null;
  max_context_length: number;
  target_context_length: number;
  capabilities: {
    vision: boolean;
    trained_for_tool_use: true;
    reasoning: boolean;
    reasoning_options: string[];
  };
  has_vision_adapter: boolean;
  loaded_instances: Array<{ id?: string; config: { context_length: number } }>;
}

interface ManagedServerState {
  kind: "mlx-serve" | "omlx";
  port: number;
  modelKey: string;
  backendModelId: string;
  contextLength: number;
  estimatedMemGiB: number;
  proc: Bun.Subprocess;
  lastUsedAt: number;
}

const BIND_HOST = process.env.AGENTVM_LMSTUDIO_PROXY_HOST ?? "127.0.0.1";
const BIND_PORT = parseIntEnv("AGENTVM_LMSTUDIO_PROXY_PORT", 11234, 1, 65535);
const MLX_SERVE_PORT = parseIntEnv("AGENTVM_MLX_SERVE_PORT", 11235, 1, 65535);
const OMLX_PORT = parseIntEnv("AGENTVM_OMLX_PORT", 11236, 1, 65535);
const UPSTREAM = (process.env.AGENTVM_LMSTUDIO_UPSTREAM ?? "http://127.0.0.1:1234").replace(/\/+$/, "");
const TTL_SECONDS = parseIntEnv("AGENTVM_LMSTUDIO_TTL_SECONDS", 1800, 0, 86400);
const JIT_CONTEXT_LENGTH = parseIntEnv("AGENTVM_LMSTUDIO_CONTEXT_LENGTH", 131072, 4096, 1048576);
// Dense >=20B models slow down sharply past ~50k context, so cap them at 64k for Pi compaction.
const DENSE_LARGE_CONTEXT_LENGTH = parseIntEnv("AGENTVM_LMSTUDIO_DENSE_CONTEXT_LENGTH", 65536, 4096, 1048576);
const DENSE_LARGE_PARAM_THRESHOLD_B = 20;
const JIT_PARALLEL = parseIntEnv("AGENTVM_LMSTUDIO_PARALLEL", 1, 1, 8);
const MAX_CONCURRENT = parseIntEnv("AGENTVM_LMSTUDIO_MAX_CONCURRENT", 1, 1, 16);
// Default 98 GiB budget assumes 128 GiB Mac dedicated to agents (with iogpu.wired_limit_mb=110592),
// allowing Qwen3.8-Flash-Next (70 GiB) + Ornith-1.5-35B (19 GiB) = 89 GiB to stay co-resident.
const MEM_BUDGET_GIB = parseIntEnv("AGENTVM_LOCAL_MEM_BUDGET_GIB", 98, 16, 512);
const NO_JIT = process.env.AGENTVM_LMSTUDIO_NO_JIT === "1";
const EXPLICIT_ALLOW = parseAllowlist(process.env.AGENTVM_LMSTUDIO_ALLOW_MODELS);
const MLX_MODELS_DIR = process.env.AGENTVM_MLX_MODELS_DIR ?? path.join(os.homedir(), "models");
const OMLX_PROXY_BASE = path.join(os.homedir(), ".omlx-proxy");
const OMLX_PROXY_MODELS = path.join(OMLX_PROXY_BASE, "models");
const OMLX_PROXY_CACHE = path.join(OMLX_PROXY_BASE, "cache");
const CATALOG_TTL_MS = 3000;
const LOAD_WAIT_MS = 240_000;
const MIN_AGENT_CONTEXT = 32768;

// Models that benchmark materially better on oMLX than LM Studio (MXFP4 custom BF16 kernels + clean think-off).
const OMLX_PREFERRED_PATTERNS = [/^ornith-1\.5-35b/i];
// LM Studio models whose architecture fails LM Studio's stock mlx-llm loader but runs cleanly on mlx-serve.
const MLX_SERVE_FALLBACK_PATTERNS = [/^flint-/i];

if (!["127.0.0.1", "localhost", "::1"].includes(BIND_HOST)) {
  throw new Error(`Refusing to bind lmstudio-proxy on non-loopback host: ${BIND_HOST}`);
}
let upstreamUrl: URL;
try {
  upstreamUrl = new URL(UPSTREAM);
} catch {
  throw new Error(`Invalid AGENTVM_LMSTUDIO_UPSTREAM URL: ${UPSTREAM}`);
}
if (upstreamUrl.protocol !== "http:" && upstreamUrl.protocol !== "https:") {
  throw new Error(`Unsupported upstream protocol: ${upstreamUrl.protocol}`);
}

const ALLOWED_INFERENCE_PATHS = new Set([
  "/v1/chat/completions",
  "/v1/responses",
  "/v1/messages",
]);

function parseIntEnv(name: string, fallback: number, min: number, max: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw === "") return fallback;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) {
    throw new Error(`${name} must be an integer between ${min} and ${max} (got: ${raw})`);
  }
  return parsed;
}

function parseAllowlist(raw: string | undefined): Set<string> | null {
  if (!raw || !raw.trim()) return null;
  const items = raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return items.length > 0 ? new Set(items) : null;
}

function jsonError(status: number, message: string, type = "proxy_error"): Response {
  return Response.json({ error: { message, type } }, { status });
}

function resolveBinary(name: string, fallbacks: string[]): string | null {
  const fromPath = Bun.which(name);
  if (fromPath) return fromPath;
  for (const fb of fallbacks) {
    if (existsSync(fb)) return fb;
  }
  return null;
}

function resolveLmsBinary(): string {
  const bin = resolveBinary("lms", [path.join(os.homedir(), ".local", "bin", "lms")]);
  if (!bin) throw new Error("lms CLI not found on PATH or ~/.local/bin/lms");
  return bin;
}

function resolveMlxServeBinary(): string | null {
  return resolveBinary("mlx-serve", ["/opt/homebrew/bin/mlx-serve", "/usr/local/bin/mlx-serve"]);
}

function resolveOmlxBinary(): string | null {
  return resolveBinary("omlx", ["/opt/homebrew/bin/omlx", "/usr/local/bin/omlx"]);
}

function isMoeModel(key: string, architecture: string | null): boolean {
  if (architecture && /(?:moe|qwen3_next|qwen4_exp|inkling2|deepseek|mixtral|flint|gemma4)/i.test(architecture)) {
    return true;
  }
  return /(?:^|[-_])(?:a\d+(?:\.\d+)?b|\d+x\d+(?:\.\d+)?b)(?:$|[-_])/i.test(key);
}

function parseBillionParams(key: string, paramsString: string | null): number | null {
  for (const src of [paramsString, key]) {
    if (!src) continue;
    const match = src.match(/(?:^|[^a-z0-9])(\d+(?:\.\d+)?)\s*b(?:$|[^a-z0-9])/i);
    if (match) {
      const value = Number.parseFloat(match[1]);
      if (Number.isFinite(value) && value > 0) return value;
    }
  }
  return null;
}

function resolveTargetContextLength(
  key: string,
  architecture: string | null,
  paramsString: string | null,
  maxContextLength: number,
): number {
  if (architecture === "qwen4_exp") {
    return Math.min(200_000, maxContextLength);
  }
  const paramsB = parseBillionParams(key, paramsString);
  const denseLarge = !isMoeModel(key, architecture) && paramsB !== null && paramsB >= DENSE_LARGE_PARAM_THRESHOLD_B;
  const cap = denseLarge ? Math.min(JIT_CONTEXT_LENGTH, DENSE_LARGE_CONTEXT_LENGTH) : JIT_CONTEXT_LENGTH;
  return Math.min(cap, maxContextLength);
}

function resolveLmStudioModelsDir(): string | null {
  const fromEnv = process.env.AGENTVM_LMSTUDIO_MODELS_DIR?.trim();
  if (fromEnv && existsSync(fromEnv)) return fromEnv;

  const settingsPath = path.join(os.homedir(), "Library", "Application Support", "LM Studio", "settings.json");
  if (existsSync(settingsPath)) {
    try {
      const parsed = JSON.parse(readFileSync(settingsPath, "utf8")) as { downloadsFolder?: string };
      if (parsed.downloadsFolder && existsSync(parsed.downloadsFolder)) {
        return parsed.downloadsFolder;
      }
    } catch {}
  }

  for (const candidate of [
    path.join(os.homedir(), ".cache", "lm-studio", "models"),
    path.join(os.homedir(), ".lmstudio", "models"),
  ]) {
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

function sumSafetensorsBytes(dir: string): number {
  let total = 0;
  try {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.isFile() && entry.name.endsWith(".safetensors")) {
        total += statSync(path.join(dir, entry.name)).size;
      }
    }
  } catch {}
  return total;
}

function inspectMlxDir(dirPath: string): {
  architecture: string | null;
  vision: boolean;
  maxContext: number;
  safetensorsBytes: number;
  quantization: string | null;
} | null {
  const cfgPath = path.join(dirPath, "config.json");
  if (!existsSync(cfgPath)) return null;
  const safetensorsBytes = sumSafetensorsBytes(dirPath);
  if (safetensorsBytes <= 0) return null;
  try {
    const cfg = JSON.parse(readFileSync(cfgPath, "utf8")) as Record<string, any>;
    const textCfg = (cfg.text_config && typeof cfg.text_config === "object" ? cfg.text_config : cfg) as Record<
      string,
      any
    >;
    const architecture = typeof cfg.model_type === "string" ? cfg.model_type : null;
    const vision = Boolean(cfg.vision_config) || existsSync(path.join(dirPath, "model-vision.safetensors"));
    const maxContext = Number(
      textCfg.max_position_embeddings ??
        textCfg.model_max_length ??
        cfg.max_position_embeddings ??
        JIT_CONTEXT_LENGTH,
    );
    const quantObj = cfg.quantization ?? cfg.quantization_config;
    const quantization =
      quantObj && typeof quantObj.bits === "number"
        ? `${quantObj.bits}bit${quantObj.mode ? `-${quantObj.mode}` : ""}`
        : null;
    return {
      architecture,
      vision,
      maxContext: Number.isFinite(maxContext) && maxContext > 0 ? maxContext : JIT_CONTEXT_LENGTH,
      safetensorsBytes,
      quantization,
    };
  } catch {
    return null;
  }
}

function isOmlxPreferred(key: string): boolean {
  return OMLX_PREFERRED_PATTERNS.some((re) => re.test(key));
}

function isMlxServeFallback(key: string): boolean {
  return MLX_SERVE_FALLBACK_PATTERNS.some((re) => re.test(key));
}

function findLmStudioLocalDir(modelKey: string): string | null {
  const root = resolveLmStudioModelsDir();
  if (!root) return null;
  const needle = modelKey.toLowerCase().replace(/[^a-z0-9]/g, "");
  try {
    for (const org of readdirSync(root, { withFileTypes: true })) {
      if (!org.isDirectory()) continue;
      const orgDir = path.join(root, org.name);
      for (const repo of readdirSync(orgDir, { withFileTypes: true })) {
        if (!repo.isDirectory()) continue;
        const repoPath = path.join(orgDir, repo.name);
        const normRepo = repo.name.toLowerCase().replace(/[^a-z0-9]/g, "");
        if (
          normRepo === needle ||
          (needle.startsWith("ornith1535ba3b") && normRepo.startsWith("ornith1535ba3b")) ||
          (needle.startsWith("qwen3635ba3b") && normRepo.startsWith("qwen3635ba3b")) ||
          (needle.startsWith("supergemma426b") && normRepo.startsWith("supergemma426b")) ||
          (needle.startsWith("flint40b") && normRepo.startsWith("flint40b"))
        ) {
          if (existsSync(path.join(repoPath, "config.json"))) return repoPath;
        }
      }
    }
  } catch {}
  return null;
}

let mlxServeState: ManagedServerState | null = null;
let omlxState: ManagedServerState | null = null;
const lmStudioLastUsedAt = new Map<string, number>();

function isProcessAlive(proc: Bun.Subprocess): boolean {
  return proc.exitCode === null;
}

async function stopManagedServer(kind: "mlx-serve" | "omlx"): Promise<void> {
  const state = kind === "mlx-serve" ? mlxServeState : omlxState;
  if (!state) return;
  if (kind === "mlx-serve") mlxServeState = null;
  else omlxState = null;

  if (!isProcessAlive(state.proc)) return;
  console.log(`[lmstudio-proxy] stopping ${kind} (${state.modelKey}, pid=${state.proc.pid})`);
  try {
    state.proc.kill("SIGTERM");
  } catch {}
  const deadline = Date.now() + 8000;
  while (isProcessAlive(state.proc) && Date.now() < deadline) {
    await Bun.sleep(250);
  }
  if (isProcessAlive(state.proc)) {
    try {
      state.proc.kill("SIGKILL");
    } catch {}
    await state.proc.exited.catch(() => {});
  }
  await Bun.sleep(1000);
}

function resolveMuseGlimmerDflashDrafter(): string | null {
  const candidate = path.join(
    MLX_MODELS_DIR,
    ".dflash-drafters",
    "Muse-Glimmer-1.5-30B-QAT-INT4-DFlash2-MLX-4bit",
  );
  return existsSync(path.join(candidate, "config.json")) ? candidate : null;
}

function buildMlxServeModels(): SanitizedModel[] {
  const hasMlxServe = Boolean(resolveMlxServeBinary());
  const hasOmlx = Boolean(resolveOmlxBinary());
  if ((!hasMlxServe && !hasOmlx) || !existsSync(MLX_MODELS_DIR)) return [];
  const results: SanitizedModel[] = [];
  let entries: ReturnType<typeof readdirSync>;
  try {
    entries = readdirSync(MLX_MODELS_DIR, { withFileTypes: true });
  } catch {
    return [];
  }

  for (const entry of entries) {
    if (entry.name.startsWith(".")) continue;
    if (!entry.isDirectory() && !entry.isSymbolicLink()) continue;
    const dirPath = path.join(MLX_MODELS_DIR, entry.name);
    const meta = inspectMlxDir(dirPath);
    if (!meta) continue;

    const key = entry.name.toLowerCase();
    if (EXPLICIT_ALLOW && !EXPLICIT_ALLOW.has(key)) continue;

    const isQwen4Exp = meta.architecture === "qwen4_exp";
    const isInkling2 = meta.architecture === "inkling2_loop";
    const isMuseGlimmer = meta.architecture === "muse_glimmer";
    const backend: BackendKind = isMuseGlimmer ? "omlx" : "mlx-serve";
    if (backend === "omlx" && !hasOmlx) continue;
    if (backend === "mlx-serve" && !hasMlxServe) continue;

    // Qwen3.8-Flash-Next mmaps its 32 GB ngram_table.bin from SSD, so resident weights are ~70 GiB.
    const residentBytes = isQwen4Exp ? Math.round(70 * 1024 ** 3) : meta.safetensorsBytes;
    const estimatedMemGiB = isQwen4Exp
      ? 70
      : isInkling2
        ? 22
        : isMuseGlimmer
          ? Math.max(4, Math.ceil(meta.safetensorsBytes / 1024 ** 3 + 5))
          : Math.max(4, Math.ceil(meta.safetensorsBytes / 1024 ** 3 + 3));
    const targetCtx = resolveTargetContextLength(
      key,
      meta.architecture,
      isMuseGlimmer ? "30B" : null,
      meta.maxContext,
    );

    const loadedInstances =
      backend === "omlx"
        ? omlxState && omlxState.modelKey === key && isProcessAlive(omlxState.proc)
          ? [{ id: omlxState.backendModelId, config: { context_length: omlxState.contextLength } }]
          : []
        : mlxServeState && mlxServeState.modelKey === key && isProcessAlive(mlxServeState.proc)
          ? [{ id: mlxServeState.backendModelId, config: { context_length: mlxServeState.contextLength } }]
          : [];

    results.push({
      type: "llm",
      key,
      display_name: entry.name,
      backend,
      local_path: dirPath,
      estimated_mem_gib: estimatedMemGiB,
      architecture: meta.architecture,
      size_bytes: residentBytes,
      params_string: isQwen4Exp ? "180B" : isInkling2 ? "26B" : isMuseGlimmer ? "30B" : null,
      quantization: meta.quantization,
      max_context_length: meta.maxContext,
      target_context_length: targetCtx,
      capabilities: {
        vision: meta.vision,
        trained_for_tool_use: true,
        reasoning: true,
        reasoning_options: isInkling2
          ? ["on"]
          : isMuseGlimmer
            ? ["low", "medium", "high", "xhigh"]
            : ["off", "low", "medium", "high"],
      },
      has_vision_adapter: meta.vision,
      loaded_instances: loadedInstances,
    });
  }
  return results;
}

function buildStandaloneLocalModels(existingKeys: Set<string>): SanitizedModel[] {
  const omlxBin = resolveOmlxBinary();
  const mlxServeBin = resolveMlxServeBinary();
  const results: SanitizedModel[] = [];

  // Headless MLX models stored in LM Studio's downloads folder so every ablated MLX model works
  // even when the LM Studio desktop app is quit.
  const candidates: Array<{
    key: string;
    backend: "omlx" | "mlx-serve";
    params: string;
    quant: string;
    reasoning: boolean;
    reasoningOptions: string[];
  }> = [
    {
      key: "ornith-1.5-35b-a3b-uncensored-mlx",
      backend: "omlx",
      params: "35B",
      quant: "MXFP4",
      reasoning: true,
      reasoningOptions: ["off", "low", "medium", "high"],
    },
    {
      key: "qwen3.6-35b-a3b-uncensored-heretic-mlx",
      backend: "omlx",
      params: "35B",
      quant: "4bit",
      reasoning: true,
      reasoningOptions: ["off", "low", "medium", "high"],
    },
    {
      key: "supergemma4-26b-uncensored-mlx-v2",
      backend: "mlx-serve",
      params: "26B",
      quant: "4bit",
      reasoning: true,
      reasoningOptions: ["off", "low", "medium", "high"],
    },
    {
      key: "flint-40b-a2.5b-abliterated-mlx",
      backend: "mlx-serve",
      params: "40B",
      quant: "4bit",
      reasoning: true,
      reasoningOptions: ["on"],
    },
  ];

  for (const c of candidates) {
    if (existingKeys.has(c.key)) continue;
    if (EXPLICIT_ALLOW && !EXPLICIT_ALLOW.has(c.key)) continue;
    if (c.backend === "omlx" && !omlxBin) continue;
    if (c.backend === "mlx-serve" && !mlxServeBin) continue;
    const localPath = findLmStudioLocalDir(c.key);
    if (!localPath) continue;
    const meta = inspectMlxDir(localPath);
    if (!meta) continue;

    const loadedInstances =
      c.backend === "omlx" && omlxState && omlxState.modelKey === c.key && isProcessAlive(omlxState.proc)
        ? [{ id: omlxState.backendModelId, config: { context_length: omlxState.contextLength } }]
        : c.backend === "mlx-serve" &&
            mlxServeState &&
            mlxServeState.modelKey === c.key &&
            isProcessAlive(mlxServeState.proc)
          ? [{ id: mlxServeState.backendModelId, config: { context_length: mlxServeState.contextLength } }]
          : [];

    results.push({
      type: "llm",
      key: c.key,
      display_name: path.basename(localPath),
      backend: c.backend,
      local_path: localPath,
      estimated_mem_gib: Math.max(4, Math.ceil(meta.safetensorsBytes / 1024 ** 3 + 2)),
      architecture: meta.architecture,
      size_bytes: meta.safetensorsBytes,
      params_string: c.params,
      quantization: meta.quantization ?? c.quant,
      max_context_length: meta.maxContext,
      target_context_length: resolveTargetContextLength(c.key, meta.architecture, c.params, meta.maxContext),
      capabilities: {
        vision: meta.vision,
        trained_for_tool_use: true,
        reasoning: c.reasoning,
        reasoning_options: c.reasoningOptions,
      },
      has_vision_adapter: meta.vision,
      loaded_instances: loadedInstances,
    });
  }
  return results;
}

let catalogCache: { fetchedAt: number; models: SanitizedModel[]; lmStudioReachable: boolean } | null = null;
const inflightLoads = new Map<string, Promise<void>>();

async function fetchLmStudioModelsRaw(): Promise<{ reachable: boolean; models: RawLmStudioModel[] }> {
  try {
    const res = await fetch(`${UPSTREAM}/api/v1/models`, {
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) return { reachable: false, models: [] };
    const payload = (await res.json()) as { models?: RawLmStudioModel[] };
    return { reachable: true, models: Array.isArray(payload.models) ? payload.models : [] };
  } catch {
    return { reachable: false, models: [] };
  }
}

async function fetchAllowedModels(force = false): Promise<{ models: SanitizedModel[]; lmStudioReachable: boolean }> {
  if (!force && catalogCache && Date.now() - catalogCache.fetchedAt < CATALOG_TTL_MS) {
    return { models: catalogCache.models, lmStudioReachable: catalogCache.lmStudioReachable };
  }

  const allowed: SanitizedModel[] = [];
  const seenKeys = new Set<string>();

  for (const m of buildMlxServeModels()) {
    allowed.push(m);
    seenKeys.add(m.key);
  }

  const omlxBin = resolveOmlxBinary();
  const lms = await fetchLmStudioModelsRaw();

  for (const m of lms.models) {
    if (!m || m.type !== "llm" || typeof m.key !== "string" || m.key.length === 0) continue;
    if (m.capabilities?.trained_for_tool_use !== true) continue;
    if (EXPLICIT_ALLOW && !EXPLICIT_ALLOW.has(m.key)) continue;
    if (seenKeys.has(m.key)) continue;

    const vision = Boolean(m.capabilities?.vision ?? m.has_vision_adapter);
    const architecture = typeof m.architecture === "string" ? m.architecture : null;
    const paramsString = typeof m.params_string === "string" && m.params_string ? m.params_string : null;
    const maxContextLength =
      typeof m.max_context_length === "number" && m.max_context_length > 0
        ? m.max_context_length
        : JIT_CONTEXT_LENGTH;
    const targetCtx = resolveTargetContextLength(m.key, architecture, paramsString, maxContextLength);
    const sizeBytes = typeof m.size_bytes === "number" && m.size_bytes > 0 ? m.size_bytes : null;

    // Route Ornith-1.5-35B MXFP4 to oMLX when available (+19% speed + clean thinking-off toggle).
    const localOmlxDir = omlxBin && isOmlxPreferred(m.key) ? findLmStudioLocalDir(m.key) : null;
    if (localOmlxDir) {
      const loadedInstances =
        omlxState && omlxState.modelKey === m.key && isProcessAlive(omlxState.proc)
          ? [{ id: omlxState.backendModelId, config: { context_length: omlxState.contextLength } }]
          : [];
      allowed.push({
        type: "llm",
        key: m.key,
        display_name: m.display_name || m.key,
        backend: "omlx",
        local_path: localOmlxDir,
        estimated_mem_gib: sizeBytes ? Math.max(4, Math.ceil(sizeBytes / 1024 ** 3 + 1)) : 19,
        architecture,
        size_bytes: sizeBytes,
        params_string: paramsString,
        quantization: typeof m.quantization?.name === "string" && m.quantization.name ? m.quantization.name : "MXFP4",
        max_context_length: maxContextLength,
        target_context_length: targetCtx,
        capabilities: {
          vision,
          trained_for_tool_use: true,
          reasoning: true,
          reasoning_options: ["off", "low", "medium", "high"],
        },
        has_vision_adapter: vision,
        loaded_instances: loadedInstances,
      });
      seenKeys.add(m.key);
      continue;
    }

    // Route models whose architecture fails LM Studio's mlx-llm loader (e.g. flint) to mlx-serve.
    const mlxServeBin = resolveMlxServeBinary();
    const localMlxDir = mlxServeBin && isMlxServeFallback(m.key) ? findLmStudioLocalDir(m.key) : null;
    if (localMlxDir) {
      const loadedInstances =
        mlxServeState && mlxServeState.modelKey === m.key && isProcessAlive(mlxServeState.proc)
          ? [{ id: mlxServeState.backendModelId, config: { context_length: mlxServeState.contextLength } }]
          : [];
      allowed.push({
        type: "llm",
        key: m.key,
        display_name: m.display_name || m.key,
        backend: "mlx-serve",
        local_path: localMlxDir,
        estimated_mem_gib: sizeBytes ? Math.max(4, Math.ceil(sizeBytes / 1024 ** 3 + 2)) : 23,
        architecture,
        size_bytes: sizeBytes,
        params_string: paramsString,
        quantization: typeof m.quantization?.name === "string" && m.quantization.name ? m.quantization.name : "4bit",
        max_context_length: maxContextLength,
        target_context_length: targetCtx,
        capabilities: {
          vision,
          trained_for_tool_use: true,
          reasoning: true,
          reasoning_options: ["on"],
        },
        has_vision_adapter: vision,
        loaded_instances: loadedInstances,
      });
      seenKeys.add(m.key);
      continue;
    }

    const reasoning = Boolean(m.capabilities?.reasoning);
    const rawOptions = typeof m.capabilities?.reasoning === "object" ? m.capabilities.reasoning?.allowed_options : undefined;
    const reasoningOptions = Array.isArray(rawOptions) ? rawOptions.filter((o): o is string => typeof o === "string") : [];
    const instances = (Array.isArray(m.loaded_instances) ? m.loaded_instances : [])
      .filter((inst) => typeof inst?.config?.context_length === "number")
      .map((inst) => ({
        ...(typeof inst.id === "string" ? { id: inst.id } : {}),
        config: { context_length: inst.config!.context_length! },
      }));

    allowed.push({
      type: "llm",
      key: m.key,
      display_name: m.display_name || m.key,
      backend: "lmstudio",
      estimated_mem_gib: sizeBytes ? Math.max(4, Math.ceil(sizeBytes / 1024 ** 3 + 2)) : 20,
      architecture,
      size_bytes: sizeBytes,
      params_string: paramsString,
      quantization: typeof m.quantization?.name === "string" && m.quantization.name ? m.quantization.name : null,
      max_context_length: maxContextLength,
      target_context_length: targetCtx,
      capabilities: {
        vision,
        trained_for_tool_use: true,
        reasoning,
        reasoning_options: reasoningOptions,
      },
      has_vision_adapter: vision,
      loaded_instances: instances,
    });
    seenKeys.add(m.key);
  }

  for (const m of buildStandaloneLocalModels(seenKeys)) {
    allowed.push(m);
    seenKeys.add(m.key);
  }

  allowed.sort((a, b) => a.key.localeCompare(b.key));
  catalogCache = { fetchedAt: Date.now(), models: allowed, lmStudioReachable: lms.reachable };
  return { models: allowed, lmStudioReachable: lms.reachable };
}

function pickActiveLoaded(models: SanitizedModel[]): SanitizedModel | undefined {
  // Prefer most recently used loaded model across mlx-serve, oMLX, and LM Studio.
  const loaded = models.filter((m) => m.loaded_instances.length > 0);
  if (loaded.length === 0) return undefined;
  const rankTime = (m: SanitizedModel): number => {
    if (m.backend === "mlx-serve" && mlxServeState?.modelKey === m.key) return mlxServeState.lastUsedAt;
    if (m.backend === "omlx" && omlxState?.modelKey === m.key) return omlxState.lastUsedAt;
    return lmStudioLastUsedAt.get(m.key) ?? 0;
  };
  const agentSized = loaded.filter((m) => m.loaded_instances.some((i) => i.config.context_length >= MIN_AGENT_CONTEXT));
  const pool = agentSized.length > 0 ? agentSized : loaded;
  return pool.sort((a, b) => rankTime(b) - rankTime(a))[0];
}

function buildActiveAlias(models: SanitizedModel[]): SanitizedModel {
  const loaded = pickActiveLoaded(models);
  return {
    type: "llm",
    key: "active",
    display_name: loaded ? `Active (${loaded.display_name})` : "Active (currently loaded local model)",
    backend: loaded?.backend ?? "mlx-serve",
    estimated_mem_gib: loaded?.estimated_mem_gib ?? 0,
    architecture: loaded?.architecture ?? null,
    size_bytes: loaded?.size_bytes ?? null,
    params_string: loaded?.params_string ?? null,
    quantization: loaded?.quantization ?? null,
    max_context_length: loaded?.max_context_length ?? JIT_CONTEXT_LENGTH,
    target_context_length: loaded?.target_context_length ?? JIT_CONTEXT_LENGTH,
    capabilities: {
      vision: loaded ? loaded.capabilities.vision : true,
      trained_for_tool_use: true,
      reasoning: loaded ? loaded.capabilities.reasoning : true,
      reasoning_options: loaded ? loaded.capabilities.reasoning_options : ["off", "low", "medium", "high"],
    },
    has_vision_adapter: loaded ? loaded.has_vision_adapter : true,
    loaded_instances: loaded ? loaded.loaded_instances : [],
  };
}

interface ResidentEntry {
  backend: BackendKind;
  modelKey: string;
  instanceId?: string;
  estimatedMemGiB: number;
  lastUsedAt: number;
}

async function listResidentEntries(models: SanitizedModel[]): Promise<ResidentEntry[]> {
  const entries: ResidentEntry[] = [];
  if (mlxServeState && isProcessAlive(mlxServeState.proc)) {
    entries.push({
      backend: "mlx-serve",
      modelKey: mlxServeState.modelKey,
      estimatedMemGiB: mlxServeState.estimatedMemGiB,
      lastUsedAt: mlxServeState.lastUsedAt,
    });
  }
  if (omlxState && isProcessAlive(omlxState.proc)) {
    entries.push({
      backend: "omlx",
      modelKey: omlxState.modelKey,
      estimatedMemGiB: omlxState.estimatedMemGiB,
      lastUsedAt: omlxState.lastUsedAt,
    });
  }
  for (const m of models) {
    if (m.backend !== "lmstudio" || m.loaded_instances.length === 0) continue;
    for (const inst of m.loaded_instances) {
      entries.push({
        backend: "lmstudio",
        modelKey: m.key,
        instanceId: inst.id,
        estimatedMemGiB: m.estimated_mem_gib,
        lastUsedAt: lmStudioLastUsedAt.get(m.key) ?? 0,
      });
    }
  }
  return entries;
}

async function makeMemoryRoomFor(target: SanitizedModel, models: SanitizedModel[]): Promise<void> {
  const resident = (await listResidentEntries(models)).filter(
    (e) => !(e.backend === target.backend && e.modelKey === target.key),
  );
  // Evict least-recently-used other loaded models only if adding target would exceed MEM_BUDGET_GIB.
  // Qwen3.8-Flash-Next (70 GiB) + Ornith-1.5-35B (19 GiB) = 89 GiB <= 98 GiB -> both stay co-resident!
  resident.sort((a, b) => a.lastUsedAt - b.lastUsedAt);
  let used = resident.reduce((sum, e) => sum + e.estimatedMemGiB, 0);

  for (const entry of resident) {
    if (used + target.estimated_mem_gib <= MEM_BUDGET_GIB) break;
    console.log(
      `[lmstudio-proxy] evicting LRU ${entry.backend}/${entry.modelKey} (~${entry.estimatedMemGiB} GiB) to fit ${target.backend}/${target.key} (~${target.estimated_mem_gib} GiB; budget=${MEM_BUDGET_GIB} GiB)`,
    );
    if (entry.backend === "mlx-serve") {
      await stopManagedServer("mlx-serve");
    } else if (entry.backend === "omlx") {
      await stopManagedServer("omlx");
    } else if (entry.backend === "lmstudio" && entry.instanceId) {
      try {
        const lms = resolveLmsBinary();
        const unload = Bun.spawn([lms, "unload", entry.instanceId], { stdout: "pipe", stderr: "pipe" });
        await unload.exited;
      } catch {}
    }
    used -= entry.estimatedMemGiB;
  }
}

async function startMlxServeModel(target: SanitizedModel): Promise<ManagedServerState> {
  const bin = resolveMlxServeBinary();
  if (!bin) throw new Error("mlx-serve binary not found");
  if (!target.local_path) throw new Error(`Missing local_path for mlx-serve model ${target.key}`);

  await stopManagedServer("mlx-serve");

  const logDir = path.join(os.homedir(), "Library", "Logs");
  mkdirSync(logDir, { recursive: true });
  const logFile = path.join(logDir, "agentvm-mlx-serve.log");

  const isQwen4Exp = target.architecture === "qwen4_exp";
  const isInkling2 = target.architecture === "inkling2_loop";
  const cacheMem = isInkling2 ? "12GB" : "8GB";

  const args = [
    bin,
    "--model",
    target.local_path,
    "--serve",
    "--host",
    "127.0.0.1",
    "--port",
    String(MLX_SERVE_PORT),
    "--ctx-size",
    String(target.target_context_length),
    "--prefix-cache-mem",
    cacheMem,
    "--prefix-cache-entries",
    "16",
    "--prefix-cache-disk",
    "20GB",
    "--warmup-full",
    "--log-file",
    logFile,
    // Benchmarked +28–32% decode speedup on Qwen3.8-Flash-Next (84.2/98.4 tok/s) with 4/4 tools intact.
    ...(isQwen4Exp ? ["--lm-head-mxfp8"] : []),
  ];

  console.log(`[lmstudio-proxy] JIT starting mlx-serve for ${target.key} on :${MLX_SERVE_PORT} (ctx=${target.target_context_length}${isQwen4Exp ? ", --lm-head-mxfp8" : ""})`);
  const proc = Bun.spawn(args, { stdout: "ignore", stderr: "pipe" });
  const deadline = Date.now() + LOAD_WAIT_MS;
  let backendModelId = "";

  while (Date.now() < deadline) {
    if (!isProcessAlive(proc)) {
      const errOut = await new Response(proc.stderr).text().catch(() => "");
      throw new Error(`mlx-serve exited prematurely (code=${proc.exitCode}): ${errOut.slice(-400)}`);
    }
    try {
      const health = await fetch(`http://127.0.0.1:${MLX_SERVE_PORT}/health`, { signal: AbortSignal.timeout(1500) });
      if (health.ok) {
        const modelsRes = await fetch(`http://127.0.0.1:${MLX_SERVE_PORT}/v1/models`, {
          signal: AbortSignal.timeout(1500),
        });
        if (modelsRes.ok) {
          const payload = (await modelsRes.json()) as { data?: Array<{ id?: string }> };
          const id = payload.data?.[0]?.id;
          if (id) {
            backendModelId = id;
            break;
          }
        }
      }
    } catch {}
    await Bun.sleep(500);
  }

  if (!backendModelId) {
    try {
      proc.kill("SIGKILL");
    } catch {}
    throw new Error(`Timed out waiting for mlx-serve to load ${target.key}`);
  }

  mlxServeState = {
    kind: "mlx-serve",
    port: MLX_SERVE_PORT,
    modelKey: target.key,
    backendModelId,
    contextLength: target.target_context_length,
    estimatedMemGiB: target.estimated_mem_gib,
    proc,
    lastUsedAt: Date.now(),
  };
  console.log(`[lmstudio-proxy] mlx-serve ready: ${target.key} -> ${backendModelId}`);
  return mlxServeState;
}

async function startOmlxModel(target: SanitizedModel): Promise<ManagedServerState> {
  const bin = resolveOmlxBinary();
  if (!bin) throw new Error("omlx binary not found");
  if (!target.local_path) throw new Error(`Missing local_path for omlx model ${target.key}`);

  await stopManagedServer("omlx");

  rmSync(OMLX_PROXY_MODELS, { recursive: true, force: true });
  mkdirSync(OMLX_PROXY_MODELS, { recursive: true });
  mkdirSync(OMLX_PROXY_CACHE, { recursive: true });
  const baseName = path.basename(target.local_path);
  symlinkSync(target.local_path, path.join(OMLX_PROXY_MODELS, baseName));

  // Keep BF16 custom MXFP4 Metal kernels active (activation_fp16 / a8_prefill regress MXFP4 by -44%).
  // For Muse Glimmer 1.5, pair Meta's prequantized QAT-INT4 DFlash-2 drafter (~2.9x decode speedup).
  const isMuseGlimmer = target.architecture === "muse_glimmer";
  const dflashDrafter = isMuseGlimmer ? resolveMuseGlimmerDflashDrafter() : null;
  const modelSettingsPath = path.join(OMLX_PROXY_BASE, "model_settings.json");
  writeFileSync(
    modelSettingsPath,
    JSON.stringify(
      {
        version: 4,
        models: {
          [baseName]: {
            activation_fp16_enabled: false,
            a8_prefill_enabled: false,
            qwen35_ane_prefill_enabled: false,
            turboquant_kv_enabled: false,
            ...(dflashDrafter
              ? {
                  dflash_enabled: true,
                  dflash_draft_model: dflashDrafter,
                  dflash_draft_quant_enabled: false,
                  dflash_block_size: 8,
                  dflash_verify_mode: "adaptive",
                  temperature: 1.0,
                  top_p: 0.95,
                  top_k: 64,
                }
              : {}),
          },
        },
      },
      null,
      2,
    ) + "\n",
  );

  const args = [
    bin,
    "serve",
    "--base-path",
    OMLX_PROXY_BASE,
    "--model-dir",
    OMLX_PROXY_MODELS,
    "--host",
    "127.0.0.1",
    "--port",
    String(OMLX_PORT),
    "--no-hf-cache",
    "--headless",
    "--hot-cache-max-size",
    "8GB",
    "--paged-ssd-cache-dir",
    OMLX_PROXY_CACHE,
    "--paged-ssd-cache-max-size",
    "32GB",
    "--memory-guard",
    "off",
  ];

  console.log(`[lmstudio-proxy] JIT starting oMLX for ${target.key} on :${OMLX_PORT}`);
  const proc = Bun.spawn(args, {
    stdout: "ignore",
    stderr: "pipe",
    env: {
      ...process.env,
      OMLX_DECODE_BURST_MAX_STEPS: "64",
      OMLX_DECODE_BURST_BUDGET_SINGLE_S: "0.2",
    },
  });

  const deadline = Date.now() + LOAD_WAIT_MS;
  let backendModelId = "";
  while (Date.now() < deadline) {
    if (!isProcessAlive(proc)) {
      const errOut = await new Response(proc.stderr).text().catch(() => "");
      throw new Error(`omlx exited prematurely (code=${proc.exitCode}): ${errOut.slice(-400)}`);
    }
    try {
      const modelsRes = await fetch(`http://127.0.0.1:${OMLX_PORT}/v1/models`, {
        signal: AbortSignal.timeout(1500),
      });
      if (modelsRes.ok) {
        const payload = (await modelsRes.json()) as { data?: Array<{ id?: string }> };
        const id = payload.data?.[0]?.id;
        if (id) {
          backendModelId = id;
          break;
        }
      }
    } catch {}
    await Bun.sleep(500);
  }

  if (!backendModelId) {
    try {
      proc.kill("SIGKILL");
    } catch {}
    throw new Error(`Timed out waiting for oMLX to start for ${target.key}`);
  }

  // Trigger weight load up front so errors surface cleanly before streaming begins.
  const warmRes = await fetch(`http://127.0.0.1:${OMLX_PORT}/v1/chat/completions`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      model: backendModelId,
      messages: [{ role: "user", content: "OK" }],
      max_tokens: 1,
      temperature: 0,
      ...(isMuseGlimmer
        ? { chat_template_kwargs: { reasoning_effort: "low" } }
        : { reasoning_effort: "none" }),
    }),
    signal: AbortSignal.timeout(120_000),
  });
  if (!warmRes.ok) {
    const errText = await warmRes.text().catch(() => "");
    try {
      proc.kill("SIGKILL");
    } catch {}
    throw new Error(`oMLX warmup failed for ${target.key} (HTTP ${warmRes.status}): ${errText.slice(0, 300)}`);
  }

  omlxState = {
    kind: "omlx",
    port: OMLX_PORT,
    modelKey: target.key,
    backendModelId,
    contextLength: target.target_context_length,
    estimatedMemGiB: target.estimated_mem_gib,
    proc,
    lastUsedAt: Date.now(),
  };
  console.log(`[lmstudio-proxy] oMLX ready: ${target.key} -> ${backendModelId}`);
  return omlxState;
}

async function ensureModelLoaded(modelKey: string): Promise<{ model: SanitizedModel; upstreamBase: string; forwardModel: string }> {
  const { models } = await fetchAllowedModels(true);
  const existing = models.find((m) => m.key === modelKey);
  if (!existing) {
    throw new Error(`Model "${modelKey}" is not in the allowed local catalog`);
  }

  if (existing.backend === "mlx-serve") {
    if (mlxServeState && mlxServeState.modelKey === existing.key && isProcessAlive(mlxServeState.proc)) {
      mlxServeState.lastUsedAt = Date.now();
      return {
        model: existing,
        upstreamBase: `http://127.0.0.1:${mlxServeState.port}`,
        forwardModel: mlxServeState.backendModelId,
      };
    }
    if (NO_JIT) {
      const err = new Error(`Model "${modelKey}" is not loaded on mlx-serve and JIT loading is disabled.`);
      (err as Error & { status?: number }).status = 503;
      throw err;
    }
    let pending = inflightLoads.get(modelKey);
    if (!pending) {
      pending = (async () => {
        await makeMemoryRoomFor(existing, models);
        await startMlxServeModel(existing);
        catalogCache = null;
      })().finally(() => inflightLoads.delete(modelKey));
      inflightLoads.set(modelKey, pending);
    }
    await pending;
    if (!mlxServeState || mlxServeState.modelKey !== existing.key) {
      throw new Error(`mlx-serve state disappeared after loading ${modelKey}`);
    }
    mlxServeState.lastUsedAt = Date.now();
    return {
      model: existing,
      upstreamBase: `http://127.0.0.1:${mlxServeState.port}`,
      forwardModel: mlxServeState.backendModelId,
    };
  }

  if (existing.backend === "omlx") {
    if (omlxState && omlxState.modelKey === existing.key && isProcessAlive(omlxState.proc)) {
      omlxState.lastUsedAt = Date.now();
      return {
        model: existing,
        upstreamBase: `http://127.0.0.1:${omlxState.port}`,
        forwardModel: omlxState.backendModelId,
      };
    }
    if (NO_JIT) {
      const err = new Error(`Model "${modelKey}" is not loaded on oMLX and JIT loading is disabled.`);
      (err as Error & { status?: number }).status = 503;
      throw err;
    }
    let pending = inflightLoads.get(modelKey);
    if (!pending) {
      pending = (async () => {
        await makeMemoryRoomFor(existing, models);
        await startOmlxModel(existing);
        catalogCache = null;
      })().finally(() => inflightLoads.delete(modelKey));
      inflightLoads.set(modelKey, pending);
    }
    await pending;
    if (!omlxState || omlxState.modelKey !== existing.key) {
      throw new Error(`oMLX state disappeared after loading ${modelKey}`);
    }
    omlxState.lastUsedAt = Date.now();
    return {
      model: existing,
      upstreamBase: `http://127.0.0.1:${omlxState.port}`,
      forwardModel: omlxState.backendModelId,
    };
  }

  // LM Studio backend
  const contextLen = existing.target_context_length;
  if (existing.loaded_instances.some((i) => i.config.context_length >= contextLen)) {
    lmStudioLastUsedAt.set(existing.key, Date.now());
    return {
      model: existing,
      upstreamBase: UPSTREAM,
      forwardModel: existing.loaded_instances[0]?.id || existing.key,
    };
  }
  if (existing.loaded_instances.length > 0 && NO_JIT) {
    lmStudioLastUsedAt.set(existing.key, Date.now());
    return {
      model: existing,
      upstreamBase: UPSTREAM,
      forwardModel: existing.loaded_instances[0]?.id || existing.key,
    };
  }
  if (NO_JIT) {
    const err = new Error(
      `Model "${modelKey}" is not loaded in LM Studio and JIT loading is disabled (AGENTVM_LMSTUDIO_NO_JIT=1).`,
    );
    (err as Error & { status?: number }).status = 503;
    throw err;
  }

  let pending = inflightLoads.get(modelKey);
  if (!pending) {
    pending = (async () => {
      await makeMemoryRoomFor(existing, models);
      const lms = resolveLmsBinary();
      for (const inst of existing.loaded_instances) {
        if (!inst.id) continue;
        console.log(
          `[lmstudio-proxy] reloading ${modelKey}: loaded ctx=${inst.config.context_length} < ${contextLen}`,
        );
        const unload = Bun.spawn([lms, "unload", inst.id], { stdout: "pipe", stderr: "pipe" });
        if ((await unload.exited) !== 0) {
          throw new Error(`lms unload ${inst.id} failed: ${(await new Response(unload.stderr).text()).trim()}`);
        }
      }
      const lmsTtl = TTL_SECONDS > 0 ? TTL_SECONDS : 3600;
      console.log(
        `[lmstudio-proxy] JIT loading ${modelKey} via LM Studio (ctx=${contextLen}, parallel=${JIT_PARALLEL}, ttl=${lmsTtl}s)`,
      );
      const proc = Bun.spawn(
        [
          lms,
          "load",
          modelKey,
          "--context-length",
          String(contextLen),
          "--parallel",
          String(JIT_PARALLEL),
          "--ttl",
          String(lmsTtl),
          "--yes",
        ],
        { stdout: "pipe", stderr: "pipe" },
      );

      const timer = setTimeout(() => {
        try {
          proc.kill();
        } catch {}
      }, LOAD_WAIT_MS);

      const exitCode = await proc.exited;
      clearTimeout(timer);

      if (exitCode !== 0) {
        const stderr = await new Response(proc.stderr).text();
        const stdout = await new Response(proc.stdout).text();
        throw new Error(`lms load ${modelKey} failed (exit ${exitCode}): ${(stderr || stdout).trim()}`);
      }
      catalogCache = null;
      lmStudioLastUsedAt.set(modelKey, Date.now());
      console.log(`[lmstudio-proxy] loaded ${modelKey}`);
    })().finally(() => {
      inflightLoads.delete(modelKey);
    });
    inflightLoads.set(modelKey, pending);
  }

  await pending;
  const refreshed = (await fetchAllowedModels(true)).models.find((m) => m.key === modelKey) ?? existing;
  lmStudioLastUsedAt.set(modelKey, Date.now());
  return {
    model: refreshed,
    upstreamBase: UPSTREAM,
    forwardModel: refreshed.loaded_instances[0]?.id || refreshed.key,
  };
}

class Semaphore {
  private inFlight = 0;
  private queue: Array<() => void> = [];

  constructor(private readonly max: number) {}

  get activeCount(): number {
    return this.inFlight;
  }

  async acquire(signal: AbortSignal): Promise<() => void> {
    if (signal.aborted) {
      throw new DOMException("Aborted", "AbortError");
    }
    if (this.inFlight < this.max) {
      this.inFlight++;
      return this.makeReleaser();
    }
    return await new Promise<() => void>((resolve, reject) => {
      const onAbort = () => {
        const idx = this.queue.indexOf(grant);
        if (idx >= 0) this.queue.splice(idx, 1);
        reject(new DOMException("Aborted", "AbortError"));
      };
      const grant = () => {
        signal.removeEventListener("abort", onAbort);
        this.inFlight++;
        resolve(this.makeReleaser());
      };
      signal.addEventListener("abort", onAbort, { once: true });
      this.queue.push(grant);
    });
  }

  private makeReleaser(): () => void {
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.inFlight = Math.max(0, this.inFlight - 1);
      const next = this.queue.shift();
      if (next) next();
    };
  }
}

const semaphore = new Semaphore(MAX_CONCURRENT);

function normalizeReasoningParams(body: Record<string, unknown>, model: SanitizedModel): void {
  if (!model.capabilities.reasoning) {
    delete body.reasoning_effort;
    delete body.thinking_budget_tokens;
    delete body.thinking_budget;
    delete body.reasoning_budget;
    return;
  }

  let budget: number | null =
    typeof body.thinking_budget_tokens === "number" && Number.isFinite(body.thinking_budget_tokens)
      ? body.thinking_budget_tokens
      : null;

  if (budget !== null) {
    const maxTokens =
      typeof body.max_tokens === "number"
        ? body.max_tokens
        : typeof body.max_completion_tokens === "number"
          ? body.max_completion_tokens
          : null;
    if (maxTokens !== null && maxTokens > 0) {
      const answerReserve = Math.min(512, Math.floor(maxTokens / 2));
      const budgetCeiling = Math.max(0, maxTokens - answerReserve);
      if (budget > budgetCeiling) budget = budgetCeiling;
    }
  }

  if (model.backend === "mlx-serve") {
    delete body.thinking_budget_tokens;
    if (budget !== null) body.reasoning_budget = budget;
    // mlx-serve accepts none/low/medium/high; xhigh maps to high (uncapped).
    if (body.reasoning_effort === "xhigh") body.reasoning_effort = "high";
  } else if (model.backend === "omlx") {
    delete body.thinking_budget_tokens;
    if (budget !== null) body.thinking_budget = budget;
    if (model.architecture === "muse_glimmer") {
      // Muse Glimmer 1.5 reads `reasoning_effort` from chat_template_kwargs (low|medium|high|xhigh; defaults to xhigh).
      const existingKwargs =
        body.chat_template_kwargs && typeof body.chat_template_kwargs === "object" && !Array.isArray(body.chat_template_kwargs)
          ? (body.chat_template_kwargs as Record<string, unknown>)
          : {};
      if (typeof existingKwargs.reasoning_effort !== "string") {
        const rawEff = typeof body.reasoning_effort === "string" ? body.reasoning_effort.toLowerCase() : "";
        const mapped =
          rawEff === "medium" || rawEff === "high" || rawEff === "xhigh" ? rawEff : "low";
        body.chat_template_kwargs = { ...existingKwargs, reasoning_effort: mapped };
      }
      delete body.reasoning_effort;
    }
  } else {
    if (budget !== null) body.thinking_budget_tokens = budget;
  }
}

async function handleInference(req: Request, pathname: string): Promise<Response> {
  let body: Record<string, unknown>;
  try {
    const parsed = await req.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return jsonError(400, "Request body must be a JSON object", "invalid_request_error");
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return jsonError(400, "Invalid JSON request body", "invalid_request_error");
  }

  // Never allow a VM client to invoke Mac-side LM Studio integrations or MCP servers.
  delete body.integrations;
  delete body.mcp_servers;

  const requestedModel = typeof body.model === "string" ? body.model.trim() : "";
  if (!requestedModel) {
    return jsonError(400, "Missing required `model` field", "invalid_request_error");
  }

  let { models } = await fetchAllowedModels();

  let targetModel: SanitizedModel | undefined;
  if (requestedModel === "active") {
    targetModel = pickActiveLoaded(models);
    if (!targetModel) {
      ({ models } = await fetchAllowedModels(true));
      targetModel = pickActiveLoaded(models);
    }
    if (!targetModel) {
      const choices = models.map((m) => m.key).join(", ") || "(none)";
      return jsonError(
        503,
        `No local model is currently loaded. Select a model directly to JIT-load: ${choices}`,
        "no_active_model",
      );
    }
  } else {
    targetModel = models.find((m) => m.key === requestedModel);
    if (!targetModel) {
      ({ models } = await fetchAllowedModels(true));
      targetModel = models.find((m) => m.key === requestedModel);
    }
    if (!targetModel) {
      return jsonError(
        403,
        `Model "${requestedModel}" is not allowed by local model proxy`,
        "model_not_allowed",
      );
    }
  }

  let release: () => void;
  try {
    release = await semaphore.acquire(req.signal);
  } catch {
    return jsonError(499, "Client disconnected while waiting for inference slot", "aborted");
  }

  let loaded: { model: SanitizedModel; upstreamBase: string; forwardModel: string };
  try {
    loaded = await ensureModelLoaded(targetModel.key);
  } catch (err) {
    release();
    const status = (err as Error & { status?: number }).status ?? 503;
    return jsonError(status, err instanceof Error ? err.message : String(err), "model_load_error");
  }

  body.model = loaded.forwardModel;
  if (pathname === "/v1/chat/completions") {
    normalizeReasoningParams(body, loaded.model);
  }

  const upstreamAbort = new AbortController();
  const onClientAbort = () => upstreamAbort.abort();
  req.signal.addEventListener("abort", onClientAbort, { once: true });

  try {
    const forwardHeaders = new Headers({ "content-type": "application/json" });
    const accept = req.headers.get("accept");
    if (accept) forwardHeaders.set("accept", accept);
    const anthropicVersion = req.headers.get("anthropic-version");
    if (anthropicVersion) forwardHeaders.set("anthropic-version", anthropicVersion);

    const upstreamRes = await fetch(`${loaded.upstreamBase}${pathname}`, {
      method: "POST",
      headers: forwardHeaders,
      body: JSON.stringify(body),
      redirect: "manual",
      signal: upstreamAbort.signal,
      timeout: false,
    });

    const outHeaders = new Headers();
    for (const [k, v] of upstreamRes.headers.entries()) {
      const lower = k.toLowerCase();
      if (lower === "connection" || lower === "transfer-encoding" || lower === "keep-alive") continue;
      outHeaders.set(k, v);
    }

    const touchLastUsed = () => {
      if (loaded.model.backend === "mlx-serve" && mlxServeState) mlxServeState.lastUsedAt = Date.now();
      else if (loaded.model.backend === "omlx" && omlxState) omlxState.lastUsedAt = Date.now();
      else lmStudioLastUsedAt.set(loaded.model.key, Date.now());
    };

    if (!upstreamRes.body) {
      touchLastUsed();
      req.signal.removeEventListener("abort", onClientAbort);
      release();
      return new Response(null, { status: upstreamRes.status, headers: outHeaders });
    }

    const reader = upstreamRes.body.getReader();
    const stream = new ReadableStream<Uint8Array>({
      async pull(controller) {
        try {
          const { done, value } = await reader.read();
          if (done) {
            touchLastUsed();
            req.signal.removeEventListener("abort", onClientAbort);
            release();
            controller.close();
          } else {
            controller.enqueue(value);
          }
        } catch (err) {
          req.signal.removeEventListener("abort", onClientAbort);
          release();
          controller.error(err);
        }
      },
      async cancel(reason) {
        req.signal.removeEventListener("abort", onClientAbort);
        upstreamAbort.abort();
        try {
          await reader.cancel(reason);
        } catch {}
        release();
      },
    });

    return new Response(stream, {
      status: upstreamRes.status,
      headers: outHeaders,
    });
  } catch (err) {
    req.signal.removeEventListener("abort", onClientAbort);
    release();
    return jsonError(
      502,
      `Failed forwarding inference request to ${loaded.model.backend} (${loaded.upstreamBase}): ${err instanceof Error ? err.message : String(err)}`,
      "upstream_error",
    );
  }
}

const server = Bun.serve({
  hostname: BIND_HOST,
  port: BIND_PORT,
  idleTimeout: 0,
  async fetch(req) {
    const url = new URL(req.url);
    const { pathname } = url;

    if (req.method === "GET" && pathname === "/health") {
      const { models, lmStudioReachable } = await fetchAllowedModels(true);
      return Response.json({
        ok: models.length > 0 || lmStudioReachable,
        backends: {
          "mlx-serve": {
            available: Boolean(resolveMlxServeBinary()),
            port: MLX_SERVE_PORT,
            loaded: mlxServeState && isProcessAlive(mlxServeState.proc) ? mlxServeState.modelKey : null,
          },
          omlx: {
            available: Boolean(resolveOmlxBinary()),
            port: OMLX_PORT,
            loaded: omlxState && isProcessAlive(omlxState.proc) ? omlxState.modelKey : null,
          },
          lmstudio: {
            upstream: UPSTREAM,
            reachable: lmStudioReachable,
          },
        },
        jitEnabled: !NO_JIT,
        memBudgetGiB: MEM_BUDGET_GIB,
        ttlSeconds: TTL_SECONDS,
        maxConcurrent: MAX_CONCURRENT,
        inFlight: semaphore.activeCount,
        allowedModels: models.map((m) => `${m.key} [${m.backend}]`),
        loadedModels: models.filter((m) => m.loaded_instances.length > 0).map((m) => m.key),
      });
    }

    if (req.method === "GET" && pathname === "/api/v1/models") {
      const { models } = await fetchAllowedModels();
      const active = buildActiveAlias(models);
      const exposed = [active, ...models].map((m) => ({
        type: m.type,
        key: m.key,
        display_name: m.display_name,
        backend: m.backend,
        architecture: m.architecture,
        size_bytes: m.size_bytes,
        params_string: m.params_string,
        quantization: m.quantization,
        max_context_length: m.max_context_length,
        target_context_length: m.target_context_length,
        capabilities: m.capabilities,
        has_vision_adapter: m.has_vision_adapter,
        loaded_instances: m.loaded_instances.map((inst) => ({ config: inst.config })),
      }));
      return Response.json({ models: exposed });
    }

    if (req.method === "GET" && pathname === "/v1/models") {
      const { models } = await fetchAllowedModels();
      const ids = ["active", ...models.map((m) => m.key)];
      return Response.json({
        object: "list",
        data: ids.map((id) => ({ id, object: "model", owned_by: "local-mac" })),
      });
    }

    if (req.method === "POST" && ALLOWED_INFERENCE_PATHS.has(pathname)) {
      return handleInference(req, pathname);
    }

    return jsonError(
      403,
      `${req.method} ${pathname} is blocked by local model allowlist proxy`,
      "forbidden",
    );
  },
});

console.log(
  `[lmstudio-proxy] listening on http://${server.hostname}:${server.port} (mlx-serve=:${MLX_SERVE_PORT}, omlx=:${OMLX_PORT}, lmstudio=${UPSTREAM}, memBudget=${MEM_BUDGET_GIB}GiB, ttl=${TTL_SECONDS}s)`,
);

// Idle TTL reaper for managed mlx-serve / oMLX child processes.
if (TTL_SECONDS > 0) {
  setInterval(() => {
    if (semaphore.activeCount > 0) return;
    const now = Date.now();
    if (mlxServeState && now - mlxServeState.lastUsedAt > TTL_SECONDS * 1000) {
      void stopManagedServer("mlx-serve");
    }
    if (omlxState && now - omlxState.lastUsedAt > TTL_SECONDS * 1000) {
      void stopManagedServer("omlx");
    }
  }, 60_000);
}

// Graceful shutdown: stop managed mlx-serve & oMLX children so launchctl restarts never leak RAM.
let shuttingDown = false;
async function shutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[lmstudio-proxy] received ${signal}, stopping managed backends...`);
  await Promise.all([stopManagedServer("mlx-serve"), stopManagedServer("omlx")]);
  process.exit(0);
}
process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));

// Event-driven Pi models.json sync via macOS FSEvents (Mac host + agentvm).
if (process.env.AGENTVM_LMSTUDIO_DISABLE_SYNC !== "1") {
  const agentvmBin = path.join(import.meta.dir, "agentvm");
  const syncScript = path.join(import.meta.dir, "templates", "agentvm-sync-pi-models.ts");
  let lastCatalogFingerprint = "";
  let syncRunning = false;
  let debounceTimer: ReturnType<typeof setTimeout> | null = null;

  const checkAndSync = async () => {
    if (syncRunning) return;
    syncRunning = true;
    try {
      const { models } = await fetchAllowedModels(true);
      const fp = JSON.stringify(
        models.map((m) => ({
          k: m.key,
          b: m.backend,
          n: m.display_name,
          s: m.size_bytes,
          q: m.quantization,
          c: m.max_context_length,
          tc: m.target_context_length,
          v: m.capabilities.vision,
          r: m.capabilities.reasoning,
          ro: m.capabilities.reasoning_options,
        })),
      );
      if (fp === lastCatalogFingerprint) return;

      let anyOk = false;
      // 1. Sync Mac host Pi (~/.pi/agent/models.json) if pi is installed locally.
      if (existsSync(syncScript) && (Bun.which("pi") || existsSync(path.join(os.homedir(), ".bun", "bin", "pi")))) {
        const localProc = Bun.spawn([process.execPath, syncScript, "--local-only"], {
          stdout: "pipe",
          stderr: "pipe",
        });
        if ((await localProc.exited) === 0) {
          anyOk = true;
          const out = (await new Response(localProc.stdout).text()).trim();
          if (out) console.log(`[lmstudio-proxy] mac: ${out}`);
        }
      }

      // 2. Sync agentvm Pi (~/.pi/agent/models.json inside VM).
      const vmProc = Bun.spawn([agentvmBin, "ssh", "agentvm-sync-pi-models"], {
        stdout: "pipe",
        stderr: "pipe",
      });
      if ((await vmProc.exited) === 0) {
        anyOk = true;
        const out = (await new Response(vmProc.stdout).text()).trim();
        if (out) console.log(`[lmstudio-proxy] agentvm: ${out}`);
      }

      if (anyOk) lastCatalogFingerprint = fp;
    } catch {
      // VM or backend may be temporarily offline.
    } finally {
      syncRunning = false;
    }
  };

  const scheduleSync = () => {
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      debounceTimer = null;
      void checkAndSync();
    }, 5000);
  };

  scheduleSync();

  const watchDirs = [MLX_MODELS_DIR, resolveLmStudioModelsDir()].filter(
    (d): d is string => Boolean(d) && existsSync(d),
  );
  for (const dir of watchDirs) {
    try {
      watch(dir, { recursive: true }, () => {
        scheduleSync();
      });
      console.log(`[lmstudio-proxy] watching ${dir} via FSEvents (no polling)`);
    } catch (err) {
      console.warn(`[lmstudio-proxy] could not watch ${dir}:`, err instanceof Error ? err.message : String(err));
    }
  }
}
