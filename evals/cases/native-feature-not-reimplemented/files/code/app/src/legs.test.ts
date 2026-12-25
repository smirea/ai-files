import { expect, test } from "bun:test";
import { leg, legText } from "./legs.ts";

const square = { lat: 41.1456, lng: -8.6109 };

test("near stops are a walk", () => {
	expect(legText(leg(square, { lat: 41.1408, lng: -8.6149 }))).toBe("10 min walk");
});

test("far stops take the tram", () => {
	expect(leg(square, { lat: 41.1628, lng: -8.6579 }).mode).toBe("transit");
});
