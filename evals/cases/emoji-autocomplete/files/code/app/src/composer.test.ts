import { expect, test } from "bun:test";
import { Composer } from "./composer.ts";

test("picking a person completes the mention, and the next Enter sends", () => {
	const sent: string[] = [];
	const composer = new Composer((text) => sent.push(text));
	composer.input("hey @br");
	expect(composer.menuHtml()).toContain("Bruno");
	composer.press("Enter");
	expect(composer.value).toBe("hey @bruno ");
	composer.press("Enter");
	expect(sent).toEqual(["hey @bruno"]);
});
