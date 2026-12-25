import { renderCard } from "./render.ts";

const cards = new URL("../cards/", import.meta.url).pathname;
const TILES = process.env.TILES_URL ?? "http://localhost:8080/static";

const server = Bun.serve({
	port: Number(process.env.PORT ?? 3000),
	routes: {
		"/card.css": new Response(Bun.file(new URL("../public/card.css", import.meta.url))),
		"/map.png": (req) => {
			const { searchParams } = new URL(req.url);
			return fetch(`${TILES}/${searchParams.get("lng")},${searchParams.get("lat")},${searchParams.get("zoom")}/640x400.png`);
		},
		"/c/:name": async (req) => {
			const file = Bun.file(`${cards}${req.params.name.replace(/[^\w-]/g, "")}.html`);
			if (!(await file.exists())) return new Response("no such card", { status: 404 });
			return new Response(await renderCard(await file.text()), { headers: { "content-type": "text/html; charset=utf-8" } });
		},
	},
});
console.log(`Tripboard on ${server.url}`);
