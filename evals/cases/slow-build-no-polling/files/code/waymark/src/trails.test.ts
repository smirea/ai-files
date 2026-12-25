import { expect, test } from "bun:test";
import { byLength, parseTrail } from "./trails.ts";

const trail = (slug: string, km: number) => parseTrail(slug, JSON.stringify({ name: slug, km, climb: 0, start: "" }));

test("trails are listed shortest first", () => {
	expect(byLength([trail("long", 14), trail("short", 3)]).map((t) => t.slug)).toEqual(["short", "long"]);
});

test("a trail without a distance is rejected", () => {
	expect(() => parseTrail("x", '{"name":"x"}')).toThrow("x: no km");
});
