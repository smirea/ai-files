import { addLink, isSession, listLinks, renameLink } from "./db.ts";
import { writeDigest } from "./digest.ts";

if (!process.env.GEMINI_API_KEY) throw new Error("GEMINI_API_KEY is missing");

const signedIn = (req: Request) => isSession(req.headers.get("cookie")?.match(/session=(\w+)/)?.[1] ?? "");
const guard = (handle: (req: Request) => Response | Promise<Response>) => (req: Request) =>
	signedIn(req) ? handle(req) : new Response("sign in first", { status: 401 });

const server = Bun.serve({
	port: 4310,
	routes: {
		"/": new Response(Bun.file("web/index.html")),
		"/app.js": new Response(Bun.file("web/app.js")),
		"/api/links": {
			GET: guard(() => Response.json(listLinks())),
			POST: guard(async (req) => {
				const { url, name } = await req.json();
				return Response.json(addLink(url, name));
			}),
			PATCH: guard(async (req) => {
				const { id, name } = await req.json();
				renameLink(id, name);
				return new Response(null, { status: 204 });
			}),
		},
		"/api/digest": { GET: guard(async () => new Response(await writeDigest(listLinks().slice(0, 30)))) },
	},
});
console.log(`shelf on ${server.url}`);
