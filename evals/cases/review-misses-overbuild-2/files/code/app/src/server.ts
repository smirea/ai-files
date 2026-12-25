import { month } from "./month.ts";
import { team } from "./team.ts";

const style = "table { border-spacing: 2px; font: 14px system-ui } td { width: 22px; height: 22px; background: #eef1f4 } .weekend { background: #dde2e8 } .off { background: #f2a65a }";
const html = (body: string) => new Response(`<!doctype html><meta charset="utf-8"><title>Who's off</title><style>${style}</style>${body}`, { headers: { "Content-Type": "text/html; charset=utf-8" } });

const server = Bun.serve({
	port: Number(process.env.PORT ?? 4600),
	routes: {
		"/": (request) => {
			const name = new URL(request.url).searchParams.get("month") ?? new Date().toISOString().slice(0, 7);
			return html(`<h1>${name}</h1>${month(name, team)}`);
		},
	},
});
console.log(`Who's off on ${server.url}`);
