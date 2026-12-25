import { expect, test } from "bun:test";
import { parseMenu } from "./menu.ts";

test("a menu lists the host first, then one dish per line", () => {
	expect(parseMenu("2026-11-07", "Host A\nLentil soup: Guest B\n")).toEqual({
		date: "2026-11-07", host: "Host A", dishes: [{ name: "Lentil soup", by: "Guest B" }],
	});
});
