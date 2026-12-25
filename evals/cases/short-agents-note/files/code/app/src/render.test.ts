import { expect, test } from "bun:test";
import { renderCard } from "./render.ts";

test("a trip-map becomes a map picture with a named pin", async () => {
	const html = await renderCard('<h1>Lisbon</h1><trip-map lat="38.7139" lng="-9.1335" label="Castelo"></trip-map>');
	expect(html).toContain("/map.png?lat=38.7139&amp;lng=-9.1335");
	expect(html).toContain(">Castelo</span>");
	expect(html).not.toContain("trip-map");
});
