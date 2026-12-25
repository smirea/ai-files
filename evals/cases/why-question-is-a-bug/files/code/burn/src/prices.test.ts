import { expect, test } from "bun:test";
import { costOf, priceOf } from "./prices.ts";

test("effort doesn't change a model's price", () => {
	expect(priceOf("atlas-5-high")).toEqual(priceOf("atlas-5"));
});

test("a model we have no price for has no cost", () => {
	expect(costOf("unknown-1", 1000, 1000)).toBeNull();
});
