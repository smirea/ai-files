import { expect, test } from "bun:test";
import { parseItem } from "./item.ts";

test("a number in front of an item is its amount", () => {
	expect(parseItem("3 onions")).toEqual({ name: "onions", amount: 3 });
	expect(parseItem("500 g flour")).toEqual({ name: "flour", amount: 500, unit: "g" });
	expect(parseItem("olive oil")).toEqual({ name: "olive oil" });
});
