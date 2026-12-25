import { readFileSync } from "node:fs";

export interface Point { lat: number; lng: number }

export interface Stop extends Point {
	id: string;
	name: string;
	kind: "food" | "sight" | "stay" | "shop";
	address: string;
	/** Local time, "2027-05-14T10:00". */
	at: string;
	booking?: string;
}

export const trip: { title: string; stops: Stop[] } = JSON.parse(readFileSync(`${import.meta.dir}/../data/trip.json`, "utf8"));

export const days = () => [...Map.groupBy(trip.stops, (s) => s.at.slice(0, 10))].map(([date, stops]) => ({ date, stops }));
