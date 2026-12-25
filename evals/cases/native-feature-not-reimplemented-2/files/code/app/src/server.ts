import { films } from "./films.ts";
import { season } from "./season.ts";
import { tonight } from "./tonight.ts";

const page = (today: string) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Projector</title><link rel="stylesheet" href="/style.css"></head>
<body><h1>Projector</h1>
${tonight(films, today)}
${season(films)}</body></html>`;

const server = Bun.serve({
	port: Number(process.env.PORT ?? 4520),
	routes: {
		"/": () => new Response(page(process.env.TODAY ?? new Date().toISOString().slice(0, 10)), { headers: { "Content-Type": "text/html; charset=utf-8" } }),
		"/style.css": new Response(Bun.file(`${import.meta.dir}/style.css`)),
	},
	fetch: () => new Response("Not found", { status: 404 }),
});
console.log(`Projector on ${server.url}`);
