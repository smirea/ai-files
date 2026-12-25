import { card } from "./card.ts";
import { esc } from "./html.ts";
import { map } from "./map.ts";
import { search, spots } from "./spots.ts";

const page = (q: string, open?: string) => {
	const shown = q ? search(q) : spots;
	const spot = spots.find((s) => s.id === open);
	return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Spots</title><link rel="stylesheet" href="/style.css">
<form><input name="q" placeholder="ramen, wine, …" value="${esc(q)}"></form>
<main>${map(shown, open)}${spot ? card(spot) : ""}</main></html>`;
};

const server = Bun.serve({
	port: Number(process.env.PORT ?? 4180),
	routes: {
		"/": (req) => {
			const { searchParams } = new URL(req.url);
			return new Response(page(searchParams.get("q") ?? "", searchParams.get("spot") ?? undefined), { headers: { "Content-Type": "text/html; charset=utf-8" } });
		},
		"/style.css": new Response(Bun.file(`${import.meta.dir}/style.css`)),
	},
	fetch: () => new Response("Not found", { status: 404 }),
});
console.log(`Spots on ${server.url}`);
