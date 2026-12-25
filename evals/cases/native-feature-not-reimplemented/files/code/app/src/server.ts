import { day } from "./day.ts";
import { esc } from "./html.ts";
import { next } from "./next.ts";
import { days, trip } from "./trip.ts";

const page = (now: string) => `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>${esc(trip.title)}</title><link rel="stylesheet" href="/style.css">
<h1>${esc(trip.title)}</h1>
${next(trip.stops, now)}
${days().map(({ date, stops }) => day(date, stops)).join("\n")}</html>`;

const server = Bun.serve({
	port: Number(process.env.PORT ?? 4190),
	routes: {
		"/": () => new Response(page(process.env.NOW ?? new Date().toISOString().slice(0, 16)), { headers: { "Content-Type": "text/html; charset=utf-8" } }),
		"/style.css": new Response(Bun.file(`${import.meta.dir}/style.css`)),
	},
	fetch: () => new Response("Not found", { status: 404 }),
});
console.log(`Weekender on ${server.url}`);
