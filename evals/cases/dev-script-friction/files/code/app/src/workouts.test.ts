import { expect, test } from "bun:test";
import { steps } from "./workouts.ts";

test("repeats are written out in order", () => {
	const workout = { name: "x", laps: [{ label: "a", seconds: 1, repeat: 2 }, { label: "b", seconds: 2 }] };
	expect(steps(workout).map((s) => s.label)).toEqual(["a", "a", "b"]);
});
