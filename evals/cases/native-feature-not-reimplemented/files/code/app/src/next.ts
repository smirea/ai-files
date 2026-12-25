import { esc, external } from "./html.ts";
import { directionsUrl } from "./maps.ts";
import type { Stop } from "./trip.ts";

/** The stop that comes next, big at the top of the page. */
export function next(stops: Stop[], now: string) {
	const stop = stops.find((s) => s.at > now);
	if (!stop) return "";
	return `<section class="next">
<p>Next, at ${stop.at.slice(11)}</p>
<h2>${esc(stop.name)}</h2>
<p>${esc(stop.address)}${stop.booking ? ` · Booking ${esc(stop.booking)}` : ""}</p>
${external(directionsUrl(stop), "Directions", "button")}
</section>`;
}
