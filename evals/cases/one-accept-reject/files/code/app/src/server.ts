import { page } from "./html.ts";
import { itinerary } from "./itinerary.ts";
import { lists } from "./lists.ts";
import { ops } from "./ops.ts";
import { load, save } from "./trip.ts";

const html = (body: string) => new Response(body, { headers: { "content-type": "text/html; charset=utf-8" } });
const back = (request: Request, headers: HeadersInit = {}) => new Response(null, { status: 303, headers: { location: request.headers.get("referer") ?? "/", ...headers } });
/** Who is looking: the name picked in the header, kept in a cookie. */
const whoIs = (request: Bun.BunRequest, people: string[]) => people.find((name) => name === request.cookies.get("me")) ?? people[0];

const server = Bun.serve({
	port: Number(process.env.PORT ?? 3000),
	routes: {
		"/": async (request) => { const trip = await load(), me = whoIs(request, trip.people); return html(page(trip.name, me, trip.people, itinerary(trip))); },
		"/lists": async (request) => { const trip = await load(), me = whoIs(request, trip.people); return html(page("Lists", me, trip.people, lists(trip))); },
		"/style.css": new Response(Bun.file(new URL("style.css", import.meta.url))),
		"/me": { POST: async (request) => back(request, { "set-cookie": `me=${(await request.formData()).get("me")}; Path=/` }) },
		"/ops": {
			POST: async (request) => {
				const { op, ...fields } = Object.fromEntries(await request.formData()) as Record<string, string>;
				if (!Object.hasOwn(ops, op)) return new Response("unknown op", { status: 400 });
				const trip = await load();
				ops[op](trip, fields, whoIs(request, trip.people));
				await save(trip);
				return back(request);
			},
		},
	},
});
console.log(`http://localhost:${server.port}`);
