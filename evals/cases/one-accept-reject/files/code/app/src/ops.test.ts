import { expect, test } from "bun:test";
import { ops } from "./ops.ts";
import type { Trip } from "./trip.ts";

const trip = (): Trip => ({ name: "Trip", start: "2027-05-07", end: "2027-05-08", people: ["Ana", "Theo"], plans: [], lists: [{ id: "packing", name: "Packing", items: [] }] });

test("a suggested item waits until somebody keeps it", () => {
	const t = trip(), { items } = t.lists[0];
	ops["suggest-item"](t, { list: "packing", name: "Kettle" }, "Theo");
	expect(items[0].suggestedBy).toBe("Theo");
	ops["keep-item"](t, { item: items[0].id }, "Ana");
	expect(items[0].suggestedBy).toBeUndefined();
});
