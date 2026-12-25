import { expect, test } from "bun:test";
import { holidayData } from "./holidays-data.ts";
import { holidaysIn, searchHolidays } from "./holidays.ts";
import { month } from "./month.ts";

test("a country has its own holidays", () => {
	expect(holidaysIn("NL", "2027-04").get("2027-04-27")?.name).toBe("King's Day");
	expect(holidaysIn("PT", "2027-04").has("2027-04-27")).toBe(false);
});

test("the list has no day twice", () => {
	const keys = holidayData.map((e) => `${e.country} ${e.day} ${e.name}`);
	expect(new Set(keys).size).toBe(keys.length);
});

test("holidays are marked in the month", () => {
	expect(month("2027-04", [{ name: "Bram", country: "NL", off: [] }])).toContain(`title="King's Day"`);
});

test("search finds a name in every country", () => {
	expect(new Set(searchHolidays("easter monday 2027").map((e) => e.day))).toEqual(new Set(["2027-03-29"]));
});
