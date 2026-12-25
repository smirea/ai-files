import { expect, test } from "bun:test";
import { daysOf, eachDay } from "./dates.ts";

test("a month has all its days", () => {
	expect(daysOf("2028-02")).toHaveLength(29);
	expect(eachDay("2026-12-30", "2027-01-02")).toEqual(["2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"]);
});
