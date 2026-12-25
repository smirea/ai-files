import { addNote, listBooks, notesOf, open, tagsOf } from "./db.ts";
import { exportMarkdown } from "./export.ts";

if (!process.env.DB) throw new Error("Set DB to the path of the SQLite file");
if (!process.env.PORT) throw new Error("Set PORT");
const db = open(process.env.DB);

const server = Bun.serve({
	port: Number(process.env.PORT),
	routes: {
		"/": () => new Response(Bun.file(new URL("../public/index.html", import.meta.url))),
		"/api/books": () => Response.json(listBooks(db).map((b) => ({ ...b, tags: tagsOf(db, b.id) }))),
		"/api/books/:id/notes": {
			GET: (req) => Response.json(notesOf(db, Number(req.params.id))),
			POST: async (req) => {
				const { page, text } = (await req.json()) as { page: number | null; text: string };
				if (!text?.trim()) return new Response("A note needs text", { status: 400 });
				addNote(db, Number(req.params.id), page, text);
				return new Response(null, { status: 201 });
			},
		},
		"/export": () => new Response(exportMarkdown(db), {
			headers: { "content-type": "text/markdown; charset=utf-8", "content-disposition": 'attachment; filename="reading-log.md"' },
		}),
	},
});
console.log(`shelf on ${server.url}`);
