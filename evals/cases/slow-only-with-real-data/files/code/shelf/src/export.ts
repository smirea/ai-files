import type { Database } from "bun:sqlite";
import { type Book, listBooks, notesOf, tagsOf } from "./db.ts";
import { anchor, day, quote, stars } from "./format.ts";

const headings: Record<Book["status"], string> = { reading: "Reading now", read: "Read", want: "Want to read" };

function section(db: Database, book: Book): string {
	const facts = [`by ${book.author}`];
	if (book.rating) facts.push(stars(book.rating));
	if (book.startedAt) facts.push(`started ${day(book.startedAt)}`);
	if (book.finishedAt) facts.push(`finished ${day(book.finishedAt)}`);
	const tags = tagsOf(db, book.id).map((t) => `#${t}`);
	const notes = notesOf(db, book.id).map((n) => `${n.page ? `p. ${n.page}` : "Note"}, ${day(n.createdAt)}\n\n${quote(n.text)}`);
	return [`### ${book.title}`, facts.join(" · "), tags.join(" "), ...notes].filter(Boolean).join("\n\n");
}

/** The whole log as one Markdown file, with a table of contents. */
export function exportMarkdown(db: Database): string {
	const books = listBooks(db);
	const parts = ["# Reading log"];
	for (const status of ["reading", "read", "want"] as const) {
		const some = books.filter((b) => b.status === status);
		if (!some.length) continue;
		parts.push(`- ${headings[status]}\n${some.map((b) => `  - [${b.title}](#${anchor(b.title)})`).join("\n")}`);
	}
	for (const status of ["reading", "read", "want"] as const) {
		const some = books.filter((b) => b.status === status);
		if (some.length) parts.push(`## ${headings[status]}`, ...some.map((b) => section(db, b)));
	}
	return `${parts.join("\n\n")}\n`;
}
