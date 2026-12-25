import { expect, test } from "bun:test";
import { addNote, open } from "./db.ts";
import { exportMarkdown } from "./export.ts";
import { autolink, wrap } from "./format.ts";

test("the export has a contents list and every note", () => {
	const db = open(":memory:");
	db.run("insert into books values (1, 'The Tide', 'Mei Tan', 'read', 4, 86400000, 172800000)");
	addNote(db, 1, 12, "Worth another look.\n\nThe ending too.");
	const text = exportMarkdown(db);
	expect(text).toContain("  - [The Tide](#the-tide)");
	expect(text).toContain("by Mei Tan · ★★★★☆ · started 2 January 1970 · finished 3 January 1970");
	expect(text).toContain("> Worth another look.\n>\n> The ending too.");
});

test("long lines break between words", () => {
	expect(wrap("one two three four", 9)).toEqual(["one two", "three", "four"]);
});

test("addresses become links", () => {
	expect(autolink("see https://example.com/a or write to mei@example.com.")).toBe("see <https://example.com/a> or write to <mei@example.com>.");
});
