import { expect, test } from "bun:test";
import { mentionsIn, renderMessage } from "./markdown.ts";

test("mentions are highlighted and notify, but not inside code", () => {
	expect(renderMessage("**hi @ada**")).toContain('<span class="mention">@Ada</span>');
	expect(renderMessage("`@ada`")).not.toContain("mention");
	expect(mentionsIn("@ada and `@bruno`")).toEqual(["ada"]);
});
