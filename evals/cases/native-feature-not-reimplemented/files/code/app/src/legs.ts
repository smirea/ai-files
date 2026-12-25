import type { Point } from "./trip.ts";

const rad = (deg: number) => deg * Math.PI / 180;

export function meters(a: Point, b: Point) {
	const x = rad(b.lng - a.lng) * Math.cos(rad((a.lat + b.lat) / 2)), y = rad(b.lat - a.lat);
	return Math.hypot(x, y) * 6_371_000;
}

export interface Leg { mode: "walk" | "transit"; minutes: number; path: Point[] }

/** The way from one stop to the next. Streets are never straight, so it adds a third. */
export function leg(a: Point, b: Point): Leg {
	const way = meters(a, b) * 1.33;
	const mode = way > 2200 ? "transit" : "walk";
	const minutes = Math.max(1, Math.round(mode === "walk" ? way / 80 : 8 + way / 330));
	return { mode, minutes, path: [a, { lat: a.lat, lng: b.lng }, b] };
}

export const legText = ({ mode, minutes }: Leg) => mode === "walk" ? `${minutes} min walk` : `${minutes} min by tram`;
