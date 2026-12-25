import { expect, test } from "bun:test";
import { Journal } from "./journal.ts";
import { latestSlot } from "./schedule.ts";

test("only one machine gets a slot, until its lease runs out", () => {
	const journal = new Journal(":memory:");
	expect(journal.claim("backup", 1, "attic", 1000, 0)).toBe(true);
	expect(journal.claim("backup", 1, "laptop", 1000, 500)).toBe(false);
	expect(journal.claim("backup", 1, "laptop", 3000, 2000)).toBe(true);
	journal.finish("backup", 1, 0, "done");
	expect(journal.claim("backup", 1, "attic", 9000, 8000)).toBe(false);
});

test("a daily slot that is still ahead today was last due yesterday", () => {
	expect(latestSlot("03:00", new Date(2026, 4, 10, 2, 0))).toEqual(new Date(2026, 4, 9, 3, 0));
});
