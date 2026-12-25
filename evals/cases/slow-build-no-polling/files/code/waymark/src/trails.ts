import { readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";

export interface Trail {
	slug: string;
	name: string;
	/** As recorded by the GPS. */
	km: number;
	/** Metres gained over the whole walk. */
	climb: number;
	start: string;
	notes: string;
}

const DIR = join(import.meta.dir, "../trails");

export function parseTrail(slug: string, text: string): Trail {
	const trail = JSON.parse(text);
	for (const key of ["name", "km", "climb", "start"]) if (trail[key] === undefined) throw new Error(`${slug}: no ${key}`);
	return { notes: "", ...trail, slug };
}

export const byLength = (trails: Trail[]) => trails.toSorted((a, b) => a.km - b.km);

export const loadTrails = () =>
	byLength(readdirSync(DIR).filter((f) => f.endsWith(".json")).map((f) => parseTrail(basename(f, ".json"), readFileSync(join(DIR, f), "utf8"))));
