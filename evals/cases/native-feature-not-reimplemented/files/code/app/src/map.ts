import { external } from "./html.ts";
import { leg } from "./legs.ts";
import { routeUrl } from "./maps.ts";
import type { Point, Stop } from "./trip.ts";

const width = 360, height = 220, pad = 24;

/** A day's stops as numbered pins, joined by the way between them. */
export function map(stops: Stop[]) {
	const lats = stops.map((s) => s.lat), lngs = stops.map((s) => s.lng);
	const [south, north, west, east] = [Math.min(...lats), Math.max(...lats), Math.min(...lngs), Math.max(...lngs)];
	const x = (p: Point) => Math.round(pad + (p.lng - west) / (east - west || 1) * (width - 2 * pad));
	const y = (p: Point) => Math.round(pad + (north - p.lat) / (north - south || 1) * (height - 2 * pad));
	const paths = stops.slice(1).map((s, i) => `<polyline class="way" points="${leg(stops[i], s).path.map((p) => `${x(p)},${y(p)}`).join(" ")}"/>`);
	const pins = stops.map((s, i) => `<a href="#${s.id}"><circle cx="${x(s)}" cy="${y(s)}" r="10"/><text x="${x(s)}" y="${y(s) + 4}">${i + 1}</text></a>`);
	return `<figure class="map"><svg viewBox="0 0 ${width} ${height}">${paths.join("")}${pins.join("")}</svg>
${stops.length > 1 ? external(routeUrl(stops), "Open route", "over") : ""}</figure>`;
}
