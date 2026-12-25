import { $ } from "bun";
import { join } from "node:path";

interface Timer { id: string; name: string; started: string; stopped?: string }

/** ISO week, like 2026-W49. */
function week(date: Date): string {
	const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
	d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
	const first = Date.UTC(d.getUTCFullYear(), 0, 1);
	return `${d.getUTCFullYear()}-W${String(Math.ceil(((d.getTime() - first) / 86_400_000 + 1) / 7)).padStart(2, "0")}`;
}

const current = week(new Date());
const timers: Timer[] = await $`laps list --all --json`.json();
const hours: Record<string, number> = {};
for (const t of timers) {
	if (!t.stopped || week(new Date(t.stopped)) !== current) continue;
	hours[t.name] = (hours[t.name] ?? 0) + (Date.parse(t.stopped) - Date.parse(t.started)) / 3_600_000;
}
for (const name in hours) hours[name] = Math.round(hours[name] * 4) / 4;
await Bun.write(join(import.meta.dir, "../weeks", `${current}.json`), `${JSON.stringify(hours, null, "\t")}\n`);
console.log(current, hours);
