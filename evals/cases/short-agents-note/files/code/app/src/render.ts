import { mapHtml } from "./map.ts";

/** Turns the file an agent wrote into the page people see. */
export async function renderCard(source: string): Promise<string> {
	const body = await new HTMLRewriter()
		.on("trip-map", {
			element(el) {
				const lat = Number(el.getAttribute("lat")), lng = Number(el.getAttribute("lng"));
				if (!el.getAttribute("lat") || !el.getAttribute("lng") || Number.isNaN(lat + lng)) throw new Error("trip-map needs lat and lng");
				el.replace(mapHtml({ lat, lng, label: el.getAttribute("label") ?? "" }), { html: true });
			},
		})
		.transform(new Response(source))
		.text();
	return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/card.css"></head><body>${body}</body></html>`;
}
