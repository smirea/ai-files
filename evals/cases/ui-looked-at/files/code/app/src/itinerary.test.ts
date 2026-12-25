import { expect, test } from "bun:test";
import { days, type Trip } from "./itinerary.ts";

const trip: Trip = {
	title: "Test",
	stays: [{ name: "Inn", from: "2027-03-01", to: "2027-03-03", checkIn: "15:00", checkOut: "9:30" }],
	plans: [{ date: "2027-03-03", time: "12:00", what: "Train" }],
};

test("days without plans are kept, and plans are in order", () => {
	expect(days(trip).map((d) => [d.label, d.plans.map((p) => p.what)])).toEqual([
		["Mon, Mar 1", ["Check in at Inn"]],
		["Tue, Mar 2", []],
		["Wed, Mar 3", ["Check out of Inn", "Train"]],
	]);
});
