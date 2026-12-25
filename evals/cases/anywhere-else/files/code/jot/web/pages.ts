import type { Note } from "../shared/store.ts";
import type { Link } from "./links.ts";
import { toHtml } from "./text.ts";

const page = (title: string, body: string) => `<!doctype html>
<meta charset="utf-8">
<title>${title}</title>
<link rel="stylesheet" href="/style.css">
<nav><a href="/">Notes</a> <a href="/links">Links</a></nav>
${body}
`;

export const notesPage = (notes: Note[]) => page("Notes", `<form method="post" action="/archive">
<input name="words" placeholder="Archive notes titled…" required> <button>Archive</button>
</form>
${notes.map((n) => `<article><h2>${Bun.escapeHTML(n.title)}</h2>${toHtml(n.body)}</article>`).join("\n")}`);

export const linksPage = (links: Link[], words: string) => page("Links", `<form>
<input name="words" type="search" value="${Bun.escapeHTML(words)}" placeholder="Find a link">
</form>
<ul>
${links.map((l) => `<li><a href="${Bun.escapeHTML(l.url)}">${Bun.escapeHTML(l.title)}</a></li>`).join("\n")}
</ul>
<form method="post">
<input name="url" type="url" placeholder="https://" required> <input name="title" placeholder="Title" required> <button>Save</button>
</form>`);
