import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { Item } from "./item.ts";

const FILE = join(process.env.HOME!, ".pantry/list.json");

export function load(): Item[] {
	try { return JSON.parse(readFileSync(FILE, "utf8")); } catch { return []; }
}

export function save(items: Item[]) {
	mkdirSync(dirname(FILE), { recursive: true });
	writeFileSync(FILE, `${JSON.stringify(items, null, "\t")}\n`);
}
