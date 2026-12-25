import { expect, test } from "bun:test";
import { grid } from "./index.ts";
import { cut } from "./text.ts";

const plain = (s: string) => s.replace(/\x1b\[[\d;]*m|\x1b\]8;[^\x07]*\x07/g, "");

test("colored cells line up with plain ones", () => {
	const out = plain(grid({ columns: [{ title: "Item" }, { title: "Left" }], rows: [["\x1b[32mBasil\x1b[39m", "12"], ["Rosemary", "3"]] }));
	const [, basil, rosemary] = out.split("\n");
	expect(basil.indexOf("12")).toBe(rosemary.indexOf("3"));
});

test("a table that doesn't fit is shortened to the terminal", () => {
	const out = plain(grid({ columns: [{ title: "Item" }, { title: "Note" }], rows: [["y".repeat(40), "x".repeat(200)]], width: 60 }));
	for (const line of out.split("\n")) expect(line.length).toBeLessThanOrEqual(60);
});

test("cutting a linked cell keeps the link closed", () => {
	expect(cut("\x1b]8;;https://example.com\x07Rosemary\x1b]8;;\x07", 5)).toBe("\x1b]8;;https://example.com\x07Rose…\x1b]8;;\x07");
});
