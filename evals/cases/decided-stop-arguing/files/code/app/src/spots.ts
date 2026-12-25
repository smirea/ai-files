import { readFileSync } from "node:fs";

export interface Spot {
	id: string;
	name: string;
	street: string;
	/** Position on the map, in map units. */
	x: number;
	y: number;
	/** Venue id at Forkful. */
	forkful: string;
	addedBy: string;
	note: string;
}

export interface Venue {
	id: string;
	rating: number;
	ratings: number;
	price: number;
	cuisines: string[];
	hours: Record<string, string | null>;
	photos: { url: string; by: string }[];
	quote: { text: string; by: string };
}

const root = `${import.meta.dir}/../data`;
const json = (path: string) => JSON.parse(readFileSync(`${root}/${path}`, "utf8"));

export const spots: Spot[] = json("spots.json");
export const venue = (id: string): Venue => json(`forkful/${id}.json`);

export function search(q: string) {
	const words = q.toLowerCase();
	return spots.filter((s) => `${s.name} ${venue(s.id).cuisines.join(" ")}`.toLowerCase().includes(words));
}
