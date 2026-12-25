import { mcp } from "./mcp.ts";
import { channelPage } from "./page.ts";
import { maxFile, Store } from "./store.ts";

const store = new Store(process.env.DATA_DIR ?? "data");
const notFound = () => new Response("Not found", { status: 404 });
const channel = (id: string) => store.channels().find((c) => c.id === id);

const server = Bun.serve({
	port: Number(process.env.PORT ?? 3000),
	routes: {
		"/": () => Response.redirect("/c/trips"),
		"/c/:channel": {
			GET: (req) => {
				const c = channel(req.params.channel);
				return c ? new Response(channelPage(store, c), { headers: { "Content-Type": "text/html; charset=utf-8" } }) : notFound();
			},
			POST: async (req) => {
				const c = channel(req.params.channel);
				if (!c) return notFound();
				const form = await req.formData();
				const author = store.member(String(form.get("author")));
				if (!author) return new Response("Unknown member", { status: 400 });
				const files = (form.getAll("files") as File[]).filter((f) => f.size > 0);
				if (files.some((f) => f.size > maxFile)) return new Response("Files can be up to 20 MB", { status: 413 });
				await store.post(c.id, author.id, String(form.get("text") ?? ""), files);
				return new Response(null, { status: 303, headers: { Location: `/c/${c.id}` } });
			},
		},
		"/files/:key": (req) => {
			const file = store.file(req.params.key);
			return file ? new Response(file.body, { headers: { "Content-Type": file.type } }) : notFound();
		},
		"/mcp": { POST: (req) => mcp(req, store) },
	},
	fetch: notFound,
});

console.log(`Porch on ${server.url}`);
