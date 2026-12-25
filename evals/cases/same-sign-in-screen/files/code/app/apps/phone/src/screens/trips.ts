import { Column, IconButton, ListRow, Row, Screen, Spacer, Text, type View } from "../ui.ts";

export interface Trip {
	id: string;
	name: string;
	dates: string;
	people: string[];
	plans: { when: string; name: string }[];
}

export const trips = (all: Trip[]): View => Screen([
	Column(20, [
		Row(12, [Text("title", "Trips"), Spacer(), IconButton("plus", "New trip", () => {})], "center"),
		Column(0, all.map((trip) => ListRow(trip.name, trip.dates, () => {}))),
	]),
]);
