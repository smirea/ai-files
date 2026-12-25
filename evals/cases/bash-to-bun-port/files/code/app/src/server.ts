import { env } from "./env.ts";
import { addChore, chores, finishChore } from "./store.ts";

const signedIn = (handler: (req: Bun.BunRequest) => Response | Promise<Response>) => (req: Bun.BunRequest) =>
	req.headers.get("authorization") === `Bearer ${env.CHORES_TOKEN}` ? handler(req) : Response.json({ error: "wrong token" }, { status: 401 });

const server = Bun.serve({
	port: new URL(env.CHORES_URL).port,
	routes: {
		"/chores": {
			GET: signedIn((req) => {
				const who = new URL(req.url).searchParams.get("who");
				return Response.json(chores().filter((c) => !c.done && (!who || c.who === who)));
			}),
			POST: signedIn(async (req) => {
				const { title, who = null, due = null } = (await req.json()) as { title?: string; who?: string | null; due?: string | null };
				if (!title) return Response.json({ error: "title is missing" }, { status: 400 });
				return Response.json(addChore({ title, who, due }), { status: 201 });
			}),
		},
		"/chores/:id/done": {
			POST: signedIn((req) => {
				const chore = finishChore(Number((req.params as { id: string }).id));
				return chore ? Response.json(chore) : Response.json({ error: "no such chore" }, { status: 404 });
			}),
		},
	},
});
console.log(`Chores on ${server.url}`);
