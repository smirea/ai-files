import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";

const endpoints = {
  firecrawl: "https://mcp.firecrawl.dev/v2/mcp",
  exa: "https://mcp.exa.ai/mcp",
};
type Provider = keyof typeof endpoints;
const pageSize = 4000;

async function call(
  provider: Provider,
  name: string,
  args: Record<string, unknown>,
  signal?: AbortSignal,
) {
  const timeout = AbortSignal.timeout(12_000);
  const response = await fetch(endpoints[provider], {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(`HTTP ${response.status}`);
  }

  // Both keyless endpoints accept stateless calls and may frame the reply as SSE.
  const body = await response.text();
  const frames = response.headers.get("content-type")?.includes("text/event-stream")
    ? body.split(/\r?\n\r?\n/).map((event) =>
        event.split(/\r?\n/).filter((line) => line.startsWith("data:")).map((line) => line.slice(5)).join("\n"),
      )
    : [body];
  for (const frame of frames) {
    if (!frame.trim()) continue;
    const { id, result, error } = JSON.parse(frame);
    if (id !== 1) continue;
    if (error || !result || result.isError) throw new Error("tool request failed");
    const text: string = result.content?.map((block: { text?: string }) => block.text).join("\n") ?? "";
    return { text, data: result.structuredContent ?? (provider === "firecrawl" ? JSON.parse(text) : undefined) };
  }
  throw new Error("missing tool response");
}

async function withBackup(
  run: (provider: Provider) => Promise<string>,
  signal?: AbortSignal,
  continuation?: Provider,
) {
  const failures: string[] = [];
  const providers: Provider[] = continuation ? [continuation] : ["firecrawl", "exa"];
  for (const provider of providers) {
    signal?.throwIfAborted();
    try {
      const text = await run(provider);
      if (!text.trim()) throw new Error("no usable results");
      return { content: [{ type: "text" as const, text }], details: { provider, failures } };
    } catch (error) {
      signal?.throwIfAborted();
      const reason = error instanceof SyntaxError ? "invalid response" : (error as Error).message;
      failures.push(`${provider}: ${reason}`);
    }
  }
  throw new Error(failures.join(". ") + (continuation ? ". Retry without the cursor." : ""));
}

interface Hit {
  title: string;
  url: string;
  description: string;
}

function exaHits(text: string): Hit[] {
  return text.split(/^Title: /m).slice(1).map((block) => {
    const [title, url] = block.split("\n", 2);
    const description = block.split(/^(?:Highlights|Text):\s*/m)[1] ?? "";
    return { title, url: url?.replace(/^URL: /, ""), description: description.replace(/\s*---\s*$/, "") };
  });
}

function compact(text: string, limit: number) {
  const line = text.replace(/\s+/g, " ").trim();
  return line.length > limit ? line.slice(0, limit - 1) + "…" : line;
}

async function search(provider: Provider, query: string, limit: number, signal?: AbortSignal) {
  const objective = "Identify relevant, authoritative sources for a concise answer.";
  let hits: Hit[];
  if (provider === "firecrawl") {
    const { data } = await call(provider, "firecrawl_search", { query, objective, limit, highlights: false }, signal);
    if (data?.success === false || !Array.isArray(data?.data?.web)) throw new Error("search unavailable");
    hits = data.data.web;
  } else {
    const { text } = await call(provider, "web_search_exa", { query, objective, numResults: limit }, signal);
    hits = exaHits(text);
  }
  const results = new Map<string, string>();
  for (const hit of hits) {
    if (!/^https?:\/\/\S+$/i.test(hit.url) || hit.url.length > 512 || results.has(hit.url)) continue;
    results.set(hit.url, [compact(hit.title || "", 100), hit.url, compact(hit.description || "", 240)].filter(Boolean).join("\n"));
    if (results.size === limit) break;
  }
  return [...results.values()].join("\n\n");
}

export default function (pi: ExtensionAPI) {
  pi.on("before_agent_start", ({ systemPromptOptions: options }) => {
    if (options.selectedTools.includes("tool_search") && pi.getAllTools().some((tool) => tool.name === "web_search")) {
      options.sections.web = 'Load web_search and web_fetch together with tool_search("web") when needed.';
    }
  });

  pi.registerTool({
    name: "web_search",
    label: "Search the web",
    exposure: "deferred",
    description: "Search the public web. Returns titles, links and snippets. Default 3 results.",
    parameters: Type.Object({
      query: Type.String({ minLength: 1 }),
      limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 5 })),
    }),
    async execute(_id, { query, limit = 3 }, signal) {
      if (!query.trim()) throw new Error("A search query is required");
      return withBackup((provider) => search(provider, query.trim(), limit, signal), signal);
    },
  });

  let lastPage: { url: string; markdown: string } | undefined;
  pi.registerTool({
    name: "web_fetch",
    label: "Read a web page",
    exposure: "deferred",
    description: "Read a public URL as text. Pass the returned cursor for the next page.",
    parameters: Type.Object({
      url: Type.String(),
      cursor: Type.Optional(Type.String({ pattern: "^(firecrawl|exa):[0-9]+$" })),
    }),
    async execute(_id, { url, cursor }, signal) {
      const target = new URL(url);
      if (!["http:", "https:"].includes(target.protocol) || target.username || target.password) {
        throw new Error("Use a public HTTP(S) URL without credentials");
      }
      const [source, position] = cursor?.split(":") ?? [];
      const offset = Number(position ?? 0);
      return withBackup(async (provider) => {
        if (provider === "exa") {
          const { text } = await call(provider, "web_fetch_exa", { urls: [url], offset, maxCharacters: pageSize }, signal);
          return text.replace(/\[Showing characters [^\]]*offset=(\d+)[^\]]*\]\s*$/, "[cursor exa:$1]").trim();
        }
        if (!cursor || lastPage?.url !== url) {
          const { data } = await call(provider, "firecrawl_scrape", {
            url, objective: "Read the main text of a public page.", formats: ["markdown"], onlyMainContent: true,
          }, signal);
          if (data.metadata?.statusCode >= 400 || !data.markdown?.trim()) throw new Error("page unavailable");
          lastPage = { url, markdown: data.markdown };
        }
        const end = offset + pageSize;
        const page = lastPage.markdown.slice(offset, end);
        return end < lastPage.markdown.length ? `${page}\n[cursor firecrawl:${end}]` : page;
      }, signal, source as Provider | undefined);
    },
  });
}
