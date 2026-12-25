import { expect, test } from "bun:test";
import { checkTemplate, DEFAULTS, fill, LIMIT } from "./templates.ts";
import { latest } from "./play.ts";

test("the default templates pass their own checks and fill completely", () => {
	for (const text of Object.values(DEFAULTS)) {
		expect(checkTemplate(text)).toEqual([]);
		expect(fill(text, latest)).not.toContain("{{");
	}
});

test("unknown tags and long templates are refused", () => {
	expect(checkTemplate("Pick {{luck}}")).toEqual(["uses {{luck}}, which is not part of the state"]);
	expect(checkTemplate("x".repeat(LIMIT + 1))).toHaveLength(1);
});
