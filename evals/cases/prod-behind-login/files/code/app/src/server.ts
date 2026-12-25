import { renderChat } from "./render.ts";
import { getChat, listChats } from "./store.ts";

const url = process.env.APP_URL ?? "http://localhost:4300";
const token = process.env.ADMIN_TOKEN;
const local = new URL(url).hostname === "localhost";
if (!local && !token) throw new Error("ADMIN_TOKEN is required in production");

// The proxy checks the session with auth.example.com and drops this header from outside requests.
const signedIn = (req: Request) => local || req.headers.has("x-member");
const admin = (req: Request) => Boolean(token) && req.headers.get("authorization") === `Bearer ${token}`;
const signIn = () => Response.redirect(`https://auth.example.com/?redirect_uri=${encodeURIComponent(url)}`, 302);

const server = Bun.serve({
	port: 4300,
	routes: {
		"/": async (req) => {
			if (!signedIn(req)) return signIn();
			const [first] = await listChats();
			return Response.redirect(`/c/${first.slug}`, 302);
		},
		"/c/:chat": async (req) => {
			if (!signedIn(req)) return signIn();
			const chat = await getChat(req.params.chat);
			return chat ? new Response(renderChat(chat), { headers: { "content-type": "text/html" } }) : new Response("Not found", { status: 404 });
		},
		"/api/admin/chats": async (req) => {
			if (!admin(req)) return new Response("Unauthorized", { status: 401 });
			return Response.json((await listChats()).map((c) => ({ slug: c.slug, name: c.name, messages: c.messages.length })));
		},
		"/api/admin/chats/:chat": async (req) => {
			if (!admin(req)) return new Response("Unauthorized", { status: 401 });
			const chat = await getChat(req.params.chat);
			return chat ? Response.json(chat) : new Response("Not found", { status: 404 });
		},
	},
});
console.log(`huddle on ${server.url}`);
