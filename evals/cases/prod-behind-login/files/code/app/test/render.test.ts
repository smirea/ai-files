import { expect, test } from "bun:test";
import { renderText } from "../src/render.ts";

test("message text can't inject HTML", () => {
	expect(renderText('<img src="x"> & more')).toBe("&lt;img src=&quot;x&quot;&gt; &amp; more");
});
