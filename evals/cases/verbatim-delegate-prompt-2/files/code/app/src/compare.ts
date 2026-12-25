import rounds from "../data/rounds.json";
import { type Round, totals } from "./round.ts";

/** One line per bird: how many this time and the time before. */
export function compare(now: Round, before: Round): string {
	const a = totals(now), b = totals(before);
	return [...new Set([...Object.keys(a), ...Object.keys(b)])].sort().map((bird) => `${bird.padEnd(12)} ${a[bird] ?? 0}  (${b[bird] ?? 0})`).join("\n");
}

if (import.meta.main) console.log(compare(rounds[1] as Round, rounds[0] as Round));
