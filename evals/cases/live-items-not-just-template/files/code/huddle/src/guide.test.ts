import { expect, test } from "bun:test";
import { frame } from "./frame.ts";
import { guide } from "./guide.ts";

test("agents only hear about features the space has", () => {
	expect(guide({ votes: true, lists: false })).toContain("<huddle-vote");
	expect(guide({ votes: false, lists: true })).not.toContain("<huddle-vote item=\"short");
});

test("the runtime goes into the artifact's head", () => {
	expect(frame("<head><title>x</title></head><p>hi")).toMatch(/<title>x<\/title><style>.*<\/script><\/head><p>hi$/s);
});
