import type { Point, Stop } from "./trip.ts";

const at = ({ lat, lng }: Point) => `${lat},${lng}`;

/** The place itself in Google Maps. */
export const placeUrl = (stop: Stop) => `https://www.google.com/maps/search/?${new URLSearchParams({ api: "1", query: `${stop.name}, ${stop.address}` })}`;

/** The way to a stop from where you are. */
export const directionsUrl = (stop: Stop) => `https://www.google.com/maps/dir/?${new URLSearchParams({ api: "1", destination: at(stop) })}`;

/** All stops of a day in order. */
export function routeUrl(stops: Stop[]) {
	const query = new URLSearchParams({ api: "1", origin: at(stops[0]), destination: at(stops.at(-1)!) });
	if (stops.length > 2) query.set("waypoints", stops.slice(1, -1).map(at).join("|"));
	return `https://www.google.com/maps/dir/?${query}`;
}
