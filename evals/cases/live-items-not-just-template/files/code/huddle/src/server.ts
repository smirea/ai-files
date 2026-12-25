import { frame } from "./frame.ts";
import { guide } from "./guide.ts";
import { store } from "./store.ts";

if (!process.env.PORT) throw new Error("Set PORT");

Bun.serve({
	port: Number(process.env.PORT),
	routes: {
		"/a/:id": async (req) => {
			const html = await store.page(req.params.id);
			return html ? new Response(frame(html), { headers: { "content-type": "text/html; charset=utf-8" } }) : new Response("No such artifact", { status: 404 });
		},
		"/api/guide": () => new Response(guide({ votes: true, lists: true })),
		"/api/votes/:item": {
			GET: async (req) => Response.json(await store.votes(req.params.item, req.headers.get("x-member") ?? undefined)),
			POST: async (req) => Response.json(await store.vote(req.params.item, req.headers.get("x-member")!, ((await req.json()) as { value: number }).value)),
		},
		"/api/lists/:name": async (req) => Response.json(await store.list(req.params.name)),
	},
});
