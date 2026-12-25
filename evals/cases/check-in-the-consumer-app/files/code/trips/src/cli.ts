#!/usr/bin/env bun
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { grid, type Row } from "termgrid";

interface Stop { time: string; what: string; place: string; address: string; status: "booked" | "open" | "idea"; note?: string }
interface Trip { title: string; dates: string; days: { day: string; stops: Stop[] }[] }

const data = join(import.meta.dir, "../data");
const load = (name: string): Promise<Trip> => Bun.file(join(data, `${name}.json`)).json();
const width = Number(process.env.COLUMNS) || process.stdout.columns || 80;
const color = { booked: 32, open: 33, idea: 90 };
const link = (text: string, url: string) => `\x1b]8;;${url}\x07${text}\x1b]8;;\x07`;
const map = (s: Stop) => link(s.place, `https://maps.example.com/?q=${encodeURIComponent(`${s.place}, ${s.address}`)}`);

const [name] = process.argv.slice(2);
if (!name) {
	const names = readdirSync(data).map((f) => f.replace(".json", ""));
	const trips = await Promise.all(names.map(load));
	console.log(grid({ columns: [{ title: "Trip" }, { title: "Dates" }, { title: "Show" }], rows: trips.map((t, i) => [t.title, t.dates, `trips ${names[i]}`]), width }));
} else {
	const trip = await load(name);
	const rows: Row[] = trip.days.flatMap((d) => [
		{ group: d.day },
		...d.stops.map((s) => [s.time, s.what, map(s), `\x1b[${color[s.status]}m${s.status}\x1b[39m`, s.note ?? ""]),
	]);
	console.log(`${trip.title} · ${trip.dates}\n`);
	console.log(grid({ columns: [{ title: "Time", align: "right" }, { title: "What" }, { title: "Place" }, { title: "Status" }, { title: "Note" }], rows, width }));
}
