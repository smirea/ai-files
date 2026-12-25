#!/usr/bin/env bun
// Replays the slots of a month for every kind of schedule and checks that none is claimed twice.
import { Journal } from "../src/journal.ts";
import { latestSlot } from "../src/schedule.ts";

const journal = new Journal(":memory:");
let claimed = 0;
for (const at of ["03:00", "sun 04:30", "every 15m"]) {
	const seen = new Set<number>();
	for (let t = Date.UTC(2026, 0, 1); t < Date.UTC(2026, 1, 1); t += 5 * 60_000) {
		const slot = latestSlot(at, new Date(t)).getTime();
		if (!journal.claim(at, slot, "ci", t + 60_000, t)) continue;
		if (seen.has(slot)) throw new Error(`${at}: slot ${slot} ran twice`);
		seen.add(slot);
		journal.finish(at, slot, 0, "");
		claimed += 1;
	}
}
console.log(`${claimed} slots, none twice`);
