import type { Result } from "./results.ts";

const YEAR_MS = 365 * 24 * 60 * 60 * 1000;

/** Everyone's points of the last year, best first. */
export function ranking(results: Result[], now = new Date()): { player: string; points: number }[] {
	const totals = new Map<string, number>();
	for (const { day, points } of results) {
		if (now.getTime() - Date.parse(day) > YEAR_MS) continue;
		for (const [player, n] of Object.entries(points)) totals.set(player, (totals.get(player) ?? 0) + n);
	}
	return [...totals].map(([player, points]) => ({ player, points })).sort((a, b) => b.points - a.points);
}
