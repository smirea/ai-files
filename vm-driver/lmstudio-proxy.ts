#!/usr/bin/env bun
/**
 * Allowlisting localhost proxy in front of LM Studio on the Mac host for agentvm.
 *
 * agentvm connects to this proxy over an SSH reverse tunnel (-R 127.0.0.1:11234).
 * Security boundary:
 *  - Binds strictly to loopback on the Mac.
 *  - Exposes ONLY inference endpoints (/v1/chat/completions, /v1/responses, /v1/messages)
 *    plus read-only sanitized model listings (/v1/models, /api/v1/models) and /health.
 *  - Blocks all LM Studio management/download/load/unload/chat-MCP endpoints (/api/*) with 403.
 *  - Allows ONLY tool-use-capable LLMs (plus virtual "active" alias for the currently loaded LLM).
 *  - Strips Mac-side tool fields (integrations / mcp_servers) from forwarded requests.
 *  - JIT-loads allowed unloaded models via `lms load --ttl` with single-flight locking, and caps concurrency.
 *  - Reloads a model that is loaded with a smaller context than the JIT context, since Pi's models.json
 *    advertises the JIT context and would otherwise overflow LM Studio's KV cache.
 */
import { existsSync, readFileSync, watch } from "node:fs";
import os from "node:os";
import path from "node:path";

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

const BIND_HOST = process.env.AGENTVM_LMSTUDIO_PROXY_HOST ?? "127.0.0.1";
const BIND_PORT = parseIntEnv("AGENTVM_LMSTUDIO_PROXY_PORT", 11234, 1, 65535);
const UPSTREAM = (process.env.AGENTVM_LMSTUDIO_UPSTREAM ?? "http://127.0.0.1:1234").replace(/\/+$/, "");
const TTL_SECONDS = parseIntEnv("AGENTVM_LMSTUDIO_TTL_SECONDS", 1200, 30, 86400);
const JIT_CONTEXT_LENGTH = parseIntEnv("AGENTVM_LMSTUDIO_CONTEXT_LENGTH", 131072, 4096, 1048576);
// Dense >=20B models slow down sharply past ~50k context (prefill drops to ~54 tok/s and KV+state outgrows
// llama-server's 8 GiB prompt cache), so cap them at 64k to trigger Pi compaction around ~45k tokens.
const DENSE_LARGE_CONTEXT_LENGTH = parseIntEnv("AGENTVM_LMSTUDIO_DENSE_CONTEXT_LENGTH", 65536, 4096, 1048576);
const DENSE_LARGE_PARAM_THRESHOLD_B = 20;
const JIT_PARALLEL = parseIntEnv("AGENTVM_LMSTUDIO_PARALLEL", 1, 1, 8);
const MAX_CONCURRENT = parseIntEnv("AGENTVM_LMSTUDIO_MAX_CONCURRENT", 1, 1, 16);
const NO_JIT = process.env.AGENTVM_LMSTUDIO_NO_JIT === "1";
const EXPLICIT_ALLOW = parseAllowlist(process.env.AGENTVM_LMSTUDIO_ALLOW_MODELS);
const CATALOG_TTL_MS = 3000;
const LOAD_WAIT_MS = 180_000;
const MIN_AGENT_CONTEXT = 32768;

function isMoeModel(key: string, architecture: string | null): boolean {
  if (architecture && /(?:moe|qwen3_next|deepseek|mixtral)/i.test(architecture)) return true;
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
  const paramsB = parseBillionParams(key, paramsString);
  const denseLarge = !isMoeModel(key, architecture) && paramsB !== null && paramsB >= DENSE_LARGE_PARAM_THRESHOLD_B;
  const cap = denseLarge ? Math.min(JIT_CONTEXT_LENGTH, DENSE_LARGE_CONTEXT_LENGTH) : JIT_CONTEXT_LENGTH;
  return Math.min(cap, maxContextLength);
}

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

function resolveLmsBinary(): string {
  const fromPath = Bun.which("lms");
  if (fromPath) return fromPath;
  const fallback = path.join(os.homedir(), ".local", "bin", "lms");
  if (existsSync(fallback)) return fallback;
  throw new Error("lms CLI not found on PATH or ~/.local/bin/lms");
}

let catalogCache: { fetchedAt: number; models: SanitizedModel[] } | null = null;
const inflightLoads = new Map<string, Promise<void>>();

async function fetchAllowedModels(force = false): Promise<SanitizedModel[]> {
  if (!force && catalogCache && Date.now() - catalogCache.fetchedAt < CATALOG_TTL_MS) {
    return catalogCache.models;
  }

  const res = await fetch(`${UPSTREAM}/api/v1/models`, {
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) {
    throw new Error(`LM Studio /api/v1/models returned HTTP ${res.status}`);
  }
  const payload = (await res.json()) as { models?: RawLmStudioModel[] };
  const rawModels = Array.isArray(payload.models) ? payload.models : [];

  const allowed: SanitizedModel[] = [];
  for (const m of rawModels) {
    if (!m || m.type !== "llm" || typeof m.key !== "string" || m.key.length === 0) continue;
    if (m.capabilities?.trained_for_tool_use !== true) continue;
    if (EXPLICIT_ALLOW && !EXPLICIT_ALLOW.has(m.key)) continue;

    const vision = Boolean(m.capabilities?.vision ?? m.has_vision_adapter);
    const reasoning = Boolean(m.capabilities?.reasoning);
    const rawOptions = typeof m.capabilities?.reasoning === "object" ? m.capabilities.reasoning?.allowed_options : undefined;
    const reasoningOptions = Array.isArray(rawOptions) ? rawOptions.filter((o): o is string => typeof o === "string") : [];
    const instances = (Array.isArray(m.loaded_instances) ? m.loaded_instances : [])
      .filter((inst) => typeof inst?.config?.context_length === "number")
      .map((inst) => ({
        ...(typeof inst.id === "string" ? { id: inst.id } : {}),
        config: { context_length: inst.config!.context_length! },
      }));

    const architecture = typeof m.architecture === "string" ? m.architecture : null;
    const paramsString = typeof m.params_string === "string" && m.params_string ? m.params_string : null;
    const maxContextLength =
      typeof m.max_context_length === "number" && m.max_context_length > 0
        ? m.max_context_length
        : JIT_CONTEXT_LENGTH;

    allowed.push({
      type: "llm",
      key: m.key,
      display_name: m.display_name || m.key,
      architecture,
      size_bytes: typeof m.size_bytes === "number" && m.size_bytes > 0 ? m.size_bytes : null,
      params_string: paramsString,
      quantization: typeof m.quantization?.name === "string" && m.quantization.name ? m.quantization.name : null,
      max_context_length: maxContextLength,
      target_context_length: resolveTargetContextLength(m.key, architecture, paramsString, maxContextLength),
      capabilities: {
        vision,
        trained_for_tool_use: true,
        reasoning,
        reasoning_options: reasoningOptions,
      },
      has_vision_adapter: vision,
      loaded_instances: instances,
    });
  }

  allowed.sort((a, b) => a.key.localeCompare(b.key));
  catalogCache = { fetchedAt: Date.now(), models: allowed };
  return allowed;
}

function pickActiveLoaded(models: SanitizedModel[]): SanitizedModel | undefined {
  return (
    models.find((m) => m.loaded_instances.some((i) => i.config.context_length >= MIN_AGENT_CONTEXT)) ??
    models.find((m) => m.loaded_instances.length > 0)
  );
}

function buildActiveAlias(models: SanitizedModel[]): SanitizedModel {
  const loaded = pickActiveLoaded(models);
  return {
    type: "llm",
    key: "active",
    display_name: loaded
      ? `Active (${loaded.display_name})`
      : "Active (currently loaded in LM Studio)",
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
      reasoning_options: loaded ? loaded.capabilities.reasoning_options : [],
    },
    has_vision_adapter: loaded ? loaded.has_vision_adapter : true,
    loaded_instances: loaded ? loaded.loaded_instances : [],
  };
}

async function ensureModelLoaded(modelKey: string): Promise<SanitizedModel> {
  const current = await fetchAllowedModels(true);
  const existing = current.find((m) => m.key === modelKey);
  if (!existing) {
    throw new Error(`Model "${modelKey}" is not in the allowed LM Studio catalog`);
  }
  const contextLen = existing.target_context_length;
  if (existing.loaded_instances.some((i) => i.config.context_length >= contextLen)) return existing;
  if (existing.loaded_instances.length > 0 && NO_JIT) return existing;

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
      console.log(
        `[lmstudio-proxy] JIT loading ${modelKey} (ctx=${contextLen}, parallel=${JIT_PARALLEL}, ttl=${TTL_SECONDS}s)`,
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
          String(TTL_SECONDS),
          "--yes",
        ],
        {
          stdout: "pipe",
          stderr: "pipe",
        },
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
        throw new Error(
          `lms load ${modelKey} failed (exit ${exitCode}): ${(stderr || stdout).trim()}`,
        );
      }
      catalogCache = null;
      console.log(`[lmstudio-proxy] loaded ${modelKey}`);
    })().finally(() => {
      inflightLoads.delete(modelKey);
    });
    inflightLoads.set(modelKey, pending);
  }

  await pending;
  const refreshed = await fetchAllowedModels(true);
  return refreshed.find((m) => m.key === modelKey) ?? existing;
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

  let models: SanitizedModel[];
  try {
    models = await fetchAllowedModels();
  } catch (err) {
    return jsonError(
      503,
      `LM Studio is not reachable at ${UPSTREAM}: ${err instanceof Error ? err.message : String(err)}`,
      "upstream_unavailable",
    );
  }

  let targetModel: SanitizedModel | undefined;
  if (requestedModel === "active") {
    targetModel = pickActiveLoaded(models);
    if (!targetModel) {
      // Refresh once without cache before returning 503 in case user just loaded a model.
      try {
        models = await fetchAllowedModels(true);
        targetModel = pickActiveLoaded(models);
      } catch {}
    }
    if (!targetModel) {
      const choices = models.map((m) => m.key).join(", ") || "(none)";
      return jsonError(
        503,
        `No tool-capable model is currently loaded in LM Studio. Load one on your Mac or select a model directly to JIT-load: ${choices}`,
        "no_active_model",
      );
    }
  } else {
    targetModel = models.find((m) => m.key === requestedModel);
    if (!targetModel) {
      try {
        models = await fetchAllowedModels(true);
        targetModel = models.find((m) => m.key === requestedModel);
      } catch {}
    }
    if (!targetModel) {
      return jsonError(
        403,
        `Model "${requestedModel}" is not allowed by agentvm LM Studio proxy`,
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

  // Loading happens inside the inference slot so a context-upgrade reload never cuts off a response still streaming.
  let loadedModel: SanitizedModel;
  try {
    loadedModel = await ensureModelLoaded(targetModel.key);
  } catch (err) {
    release();
    const status = (err as Error & { status?: number }).status ?? 503;
    return jsonError(status, err instanceof Error ? err.message : String(err), "model_load_error");
  }

  const forwardModel = loadedModel.loaded_instances[0]?.id || loadedModel.key;
  body.model = forwardModel;

  const upstreamAbort = new AbortController();
  const onClientAbort = () => upstreamAbort.abort();
  req.signal.addEventListener("abort", onClientAbort, { once: true });

  try {
    const forwardHeaders = new Headers({ "content-type": "application/json" });
    const accept = req.headers.get("accept");
    if (accept) forwardHeaders.set("accept", accept);
    const anthropicVersion = req.headers.get("anthropic-version");
    if (anthropicVersion) forwardHeaders.set("anthropic-version", anthropicVersion);

    const upstreamRes = await fetch(`${UPSTREAM}${pathname}`, {
      method: "POST",
      headers: forwardHeaders,
      body: JSON.stringify(body),
      redirect: "manual",
      signal: upstreamAbort.signal,
      // Bun's fetch aborts after 360s by default, and LM Studio sends nothing while it processes a long prompt
      // (a 70k-token prompt on a dense 27B takes longer), so every long turn was cut off and retried from zero.
      timeout: false,
    });

    const outHeaders = new Headers();
    for (const [k, v] of upstreamRes.headers.entries()) {
      const lower = k.toLowerCase();
      if (lower === "connection" || lower === "transfer-encoding" || lower === "keep-alive") continue;
      outHeaders.set(k, v);
    }

    if (!upstreamRes.body) {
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
      `Failed forwarding inference request to LM Studio: ${err instanceof Error ? err.message : String(err)}`,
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
      try {
        const models = await fetchAllowedModels(true);
        return Response.json({
          ok: true,
          upstream: UPSTREAM,
          upstreamReachable: true,
          jitEnabled: !NO_JIT,
          jitContextLength: JIT_CONTEXT_LENGTH,
          denseLargeContextLength: DENSE_LARGE_CONTEXT_LENGTH,
          jitParallel: JIT_PARALLEL,
          ttlSeconds: TTL_SECONDS,
          maxConcurrent: MAX_CONCURRENT,
          inFlight: semaphore.activeCount,
          allowedModels: models.map((m) => m.key),
          loadedModels: models.filter((m) => m.loaded_instances.length > 0).map((m) => m.key),
        });
      } catch (err) {
        return Response.json(
          {
            ok: false,
            upstream: UPSTREAM,
            upstreamReachable: false,
            error: err instanceof Error ? err.message : String(err),
          },
          { status: 503 },
        );
      }
    }

    if (req.method === "GET" && pathname === "/api/v1/models") {
      try {
        const models = await fetchAllowedModels();
        const active = buildActiveAlias(models);
        const exposed = [active, ...models].map((m) => ({
          type: m.type,
          key: m.key,
          display_name: m.display_name,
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
      } catch (err) {
        return jsonError(
          503,
          `LM Studio is not reachable at ${UPSTREAM}: ${err instanceof Error ? err.message : String(err)}`,
          "upstream_unavailable",
        );
      }
    }

    if (req.method === "GET" && pathname === "/v1/models") {
      try {
        const models = await fetchAllowedModels();
        const ids = ["active", ...models.map((m) => m.key)];
        return Response.json({
          object: "list",
          data: ids.map((id) => ({ id, object: "model", owned_by: "lmstudio-mac" })),
        });
      } catch (err) {
        return jsonError(
          503,
          `LM Studio is not reachable at ${UPSTREAM}: ${err instanceof Error ? err.message : String(err)}`,
          "upstream_unavailable",
        );
      }
    }

    if (req.method === "POST" && ALLOWED_INFERENCE_PATHS.has(pathname)) {
      return handleInference(req, pathname);
    }

    return jsonError(
      403,
      `${req.method} ${pathname} is blocked by agentvm LM Studio allowlist proxy`,
      "forbidden",
    );
  },
});

console.log(
  `[lmstudio-proxy] listening on http://${server.hostname}:${server.port} -> ${UPSTREAM} (jit=${!NO_JIT}, ctx=${JIT_CONTEXT_LENGTH}, denseCtx=${DENSE_LARGE_CONTEXT_LENGTH}, parallel=${JIT_PARALLEL}, ttl=${TTL_SECONDS}s, maxConcurrent=${MAX_CONCURRENT})`,
);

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

// Event-driven sync via macOS FSEvents (zero polling / zero idle wakeups).
if (process.env.AGENTVM_LMSTUDIO_DISABLE_SYNC !== "1") {
  const agentvmBin = path.join(import.meta.dir, "agentvm");
  let lastCatalogFingerprint = "";
  let syncRunning = false;
  let debounceTimer: ReturnType<typeof setTimeout> | null = null;

  const checkAndSync = async () => {
    if (syncRunning) return;
    syncRunning = true;
    try {
      const models = await fetchAllowedModels(true);
      const fp = JSON.stringify(
        models.map((m) => ({
          k: m.key,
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
      const proc = Bun.spawn([agentvmBin, "ssh", "agentvm-sync-pi-models"], {
        stdout: "pipe",
        stderr: "pipe",
      });
      const exitCode = await proc.exited;
      if (exitCode === 0) {
        lastCatalogFingerprint = fp;
        const out = (await new Response(proc.stdout).text()).trim();
        if (out) console.log(`[lmstudio-proxy] ${out}`);
      }
    } catch {
      // LM Studio or VM may be temporarily offline.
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

  // One sync on proxy startup, then only when the models directory actually changes.
  scheduleSync();

  const modelsDir = resolveLmStudioModelsDir();
  if (modelsDir) {
    try {
      watch(modelsDir, { recursive: true }, () => {
        scheduleSync();
      });
      console.log(`[lmstudio-proxy] watching ${modelsDir} via FSEvents (no polling)`);
    } catch (err) {
      console.warn(`[lmstudio-proxy] could not watch ${modelsDir}:`, err instanceof Error ? err.message : String(err));
    }
  }
}
