import { expect, test } from "bun:test";
import { itinerary } from "./itinerary.ts";
import type { Trip } from "./trip.ts";

const trip = (plans: Trip["plans"]): Trip => ({ name: "Trip", people: ["ana"], stays: [{ city: "Kyoto", from: "2027-04-05", to: "2027-04-06" }], plans });

test("plans are in order of time on their day", () => {
	const text = itinerary(trip([
		{ id: "b", title: "Lunch", city: "Kyoto", day: "2027-04-05", start: "12:00" },
		{ id: "a", title: "Temple", city: "Kyoto", day: "2027-04-05", start: "09:00" },
	]));
	expect(text.indexOf("Temple")).toBeLessThan(text.indexOf("Lunch"));
	expect(text).toContain("nothing planned");
});
