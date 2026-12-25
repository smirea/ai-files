import { expect, test } from "bun:test";
import { sleeps } from "./timeline.ts";

test("a short wake-up doesn't split a sleep", () => {
	const merged = sleeps([
		{ kind: "sleep", start: "2026-12-01T00:10:00", end: "2026-12-01T03:00:00" },
		{ kind: "sleep", start: "2026-12-01T03:20:00", end: "2026-12-01T07:30:00" },
	]);
	expect(merged).toEqual([{ kind: "sleep", start: "2026-12-01T00:10:00", end: "2026-12-01T07:30:00" }]);
});
