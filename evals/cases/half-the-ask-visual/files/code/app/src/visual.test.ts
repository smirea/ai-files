import { expect, test } from "bun:test";
import { visual } from "./visual.ts";

test("only strips get arrows", () => {
	expect(visual("<table></table>")).not.toContain("button");
	expect(visual(`<div class="strip"></div>`).match(/<button/g)).toHaveLength(2);
});
