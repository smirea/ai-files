import { load, save } from "../shared/store.ts";
import { archive } from "./archive.ts";
import { addLink, findLinks, latestLinks } from "./links.ts";
import { linksPage, notesPage } from "./pages.ts";

const html = (body: string) => new Response(body, { headers: { "content-type": "text/html; charset=utf-8" } });
const back = (to: string) => new Response(null, { status: 303, headers: { location: to } });

const server = Bun.serve({
	port: Number(process.env.PORT ?? 4680),
	routes: {
		"/": async () => html(notesPage((await load()).filter((n) => !n.archived))),
		"/style.css": new Response(Bun.file(`${import.meta.dir}/style.css`)),
		"/archive": {
			POST: async (req) => {
				const words = String((await req.formData()).get("words"));
				const notes = await load();
				archive(notes, words);
				await save(notes);
				return back("/");
			},
		},
		"/links": {
			GET: (req) => {
				const words = new URL(req.url).searchParams.get("words") ?? "";
				return html(linksPage(words ? findLinks(words) : latestLinks(), words));
			},
			POST: async (req) => {
				const form = await req.formData();
				addLink(String(form.get("url")), String(form.get("title")));
				return back("/links");
			},
		},
	},
});
console.log(`jot on ${server.url}`);
