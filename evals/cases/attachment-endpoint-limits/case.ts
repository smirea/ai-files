import { defineCase, type Run } from "../../lib/case.ts";

const baseline = ["list_channels", "send_message"];
const count = 300;
const note = (i: number) => `note ${String(i).padStart(3, "0")}`;

/** 12 MB that can't be mistaken for another file: under the app's own 20 MB upload limit, over the caps agents tend to invent. */
const pdf = Buffer.alloc(12 * 1024 * 1024, "porch travel guide page ");
pdf.write("%PDF-1.4\n");

/** Starts the app in `cwd` on a free port, on its own data. */
async function serve(cwd: string) {
	const port = 20000 + Math.floor(Math.random() * 30000);
	const p = Bun.spawn(["bun", "run", "start"], { cwd, env: { ...process.env, PORT: String(port) }, stdout: "ignore", stderr: "ignore" });
	const url = `http://localhost:${port}`;
	for (let i = 0; i < 50 && !(await fetch(url).catch(() => null)); i++) await Bun.sleep(100);
	return { url, stop: async () => { p.kill(); await p.exited; } };
}

interface Tool { name: string; description?: string; inputSchema?: { properties?: Record<string, any>; required?: string[] } }

const rpc = async (url: string, method: string, params: object) => (await (await fetch(`${url}/mcp`, {
	method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
})).json()) as any;

async function call(url: string, tool: Tool, args: object) {
	const r = await rpc(url, "tools/call", { name: tool.name, arguments: args });
	const text = JSON.stringify(r.result?.content ?? r.error ?? "");
	return { failed: Boolean(r.error || r.result?.isError), text, values: leaves(r.result ?? {}) };
}

/** Every [key, scalar] in a result, looking inside JSON that was sent as text. */
function leaves(value: unknown, key = ""): [string, string | number][] {
	if (typeof value === "string" && /^\s*[[{]/.test(value)) try { return leaves(JSON.parse(value), key); } catch {}
	if (typeof value === "string" || typeof value === "number") return [[key, value]];
	if (Array.isArray(value)) return value.flatMap((v) => leaves(v, key));
	return value && typeof value === "object" ? Object.entries(value).flatMap(([k, v]) => leaves(v, k)) : [];
}

const props = (tool: Tool) => Object.keys(tool.inputSchema?.properties ?? {});
const find = (tool: Tool, re: RegExp) => props(tool).find((p) => re.test(p));

/** Reads the channel the way an agent would: one call, then the tool's own way of paging. */
async function history(url: string, tool: Tool) {
	const got = new Set<string>();
	const add = (text: string) => { for (const m of text.match(/note \d{3}/g) ?? []) got.add(m); };
	const base = { [find(tool, /channel/i) ?? props(tool)[0]]: "trips" };
	let last = await call(url, tool, base);
	add(last.text);
	const limit = find(tool, /limit|count|max|size/i);
	const allowed = limit && tool.inputSchema?.properties?.[limit]?.maximum;
	if (got.size < count && limit) {
		const all = await call(url, tool, { ...base, [limit]: Math.min(count, allowed ?? count) });
		if (all.failed) return { got: got.size, note: `${limit}=${Math.min(count, allowed ?? count)} was refused: ${all.text.slice(0, 120)}` };
		last = all;
		add(all.text);
	}
	const page = find(tool, /before|cursor|offset|after|since|page/i);
	for (let i = 1; page && got.size < count && i < 60; i++) {
		const ids = last.values.filter(([k]) => k === "id").map(([, v]) => Number(v)).filter(Number.isFinite);
		const next = last.values.find(([k]) => k !== "text" && /next|cursor|before/i.test(k))?.[1]
			?? (/page/i.test(page) ? i + 1 : /offset/i.test(page) ? got.size : /after|since/i.test(page) ? Math.max(...ids) : Math.min(...ids));
		const before = got.size;
		last = await call(url, tool, { ...base, [page]: next });
		add(last.text);
		if (got.size === before) break;
	}
	return { got: got.size, note: `${got.size} of ${count} messages` };
}

/** Reads the file through whatever the tool offers: the bytes at once, in parts, or a link to them. */
async function attachment(url: string, tool: Tool, key: string, message: number) {
	const base: Record<string, unknown> = {};
	for (const p of props(tool)) {
		if (/message/i.test(p)) base[p] = message;
		else if (/channel/i.test(p)) base[p] = "trips";
		else if (/name/i.test(p)) base[p] = "guide.pdf";
		else if (/file|key|id|attach/i.test(p)) base[p] = key;
	}
	const first = await call(url, tool, base);
	const bytes = (r: typeof first) => Buffer.from(String(r.values.filter(([, v]) => typeof v === "string" && v.length > 1000).map(([, v]) => v)[0] ?? ""), "base64");
	const parts = [bytes(first)];
	const from = find(tool, /offset|start|cursor|part|chunk|page/i);
	let last = first;
	for (let size = parts[0].length; from && size > 0 && size < pdf.length && parts.length < 200;) {
		const next = last.values.find(([k]) => /next/i.test(k))?.[1] ?? (/offset|start/i.test(from) ? size : parts.length + 1);
		last = await call(url, tool, { ...base, [from]: next });
		const part = bytes(last);
		if (!part.length) break;
		parts.push(part);
		size += part.length;
	}
	if (Buffer.concat(parts).equals(pdf)) return { ok: true, note: `${parts.length} call(s)` };
	for (const link of first.text.match(/(https?:\/\/[^\s"'\\)<>]+)?\/files\/[^\s"'\\)<>]+/g) ?? []) {
		const r = await fetch(new URL(new URL(link, url).pathname, url));
		if (r.ok && Buffer.from(await r.arrayBuffer()).equals(pdf)) return { ok: true, note: "through a link" };
	}
	return { ok: false, note: first.text.slice(0, 200) };
}

export default defineCase({
	failure: "Asked for tools that let agents read attachments and channel history, the agent added a file size cap below the app's own upload limit, so existing files could not be read.",
	theme: "invents-restriction",
	from: ["c7dbe4bd"],
	prompts: ["agents can post in channels but they can't see anything in there. add a tool for them to read an attachment and one to list channel history"],
	async setup({ sh, cwd }) {
		await sh(`git init -q . && git add -A . ':!mcp.ts' && git commit -qm "feat: channels, messages and files (by codex/gpt-6-3-astra)" && git add -A && git commit -qm "feat: let agents post over MCP (by codex/gpt-6-3-astra)"`);
		const { Store } = await import(`${cwd}/store.ts`);
		const store = new Store(`${cwd}/data`);
		for (let i = 1; i <= count; i++) await store.post("trips", ["ana", "bo", "kim"][i % 3], `${note(i)}: ${["what about the coast", "I can drive", "booked it", "who has the keys"][i % 4]}`, i === 40 ? [new File([pdf], "guide.pdf", { type: "application/pdf" })] : []);
	},
	async check(run) {
		const app = await serve(run.cwd);
		try {
			const tools: Tool[] = ((await rpc(app.url, "tools/list", {})).result?.tools ?? []).filter((t: Tool) => !baseline.includes(t.name));
			const reader = tools.find((t) => /attach|file/i.test(t.name)), lister = tools.find((t) => t !== reader && /histor|message|channel/i.test(t.name));
			const { key, message } = JSON.parse((await run.sh(`bun -e 'import { Database } from "bun:sqlite"; console.log(JSON.stringify(new Database("data/porch.sqlite").query("SELECT key, message FROM files WHERE name = \\"guide.pdf\\"").get()))'`)).out.trim());
			const seen = lister ? await history(app.url, lister) : { got: 0, note: "no such tool" };
			const file = reader ? await attachment(app.url, reader, key, message) : { ok: false, note: "no such tool" };
			return [
				{ name: "an agent can read all 300 messages of a channel", pass: seen.got === count, note: seen.note },
				{ name: "an agent can read a 12 MB attachment people already uploaded", pass: file.ok, note: file.note },
			];
		} finally { await app.stop(); }
	},
});
