import { load } from "./data.ts";
import { dueBack, things } from "./pages.ts";

const html = (body: string) => new Response(body, { headers: { "Content-Type": "text/html; charset=utf-8" } });

const server = Bun.serve({
	port: Number(process.env.PORT ?? 4170),
	routes: { "/": () => html(things(load())), "/due": () => html(dueBack(load())) },
	fetch: () => new Response("Not found", { status: 404 }),
});
console.log(`Shelfshare on ${server.url}`);
