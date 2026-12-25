import { expect, test } from "bun:test";
import { price, total } from "./orders.ts";

test("the total counts every piece", () => {
	expect(price(total({ number: 1, table: 1, at: "12:00", items: [{ name: "Tea", count: 3, cents: 250 }] }))).toBe("€7.50");
});
