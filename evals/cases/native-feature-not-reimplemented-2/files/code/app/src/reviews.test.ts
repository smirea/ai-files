import { expect, test } from "bun:test";
import { average, stars } from "./reviews.ts";

test("the average keeps its half star", () => {
	expect(average([{ by: "a", stars: 3, text: "" }, { by: "b", stars: 4, text: "" }])).toBe(3.5);
	expect(stars(3.5)).toBe("★★★½");
});
