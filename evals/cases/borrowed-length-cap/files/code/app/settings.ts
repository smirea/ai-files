import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DEFAULTS, type Templates } from "./templates.ts";

export interface Settings { hero: "badger" | "shrew" | "hare"; stopFloor: number }

const dir = process.env.DATA_DIR ?? "data";
mkdirSync(dir, { recursive: true });

const load = <T>(name: string, fallback: T): T => {
	const path = join(dir, `${name}.json`);
	return existsSync(path) ? { ...fallback, ...JSON.parse(readFileSync(path, "utf8")) } : fallback;
};
const save = (name: string, value: object) => writeFileSync(join(dir, `${name}.json`), JSON.stringify(value, null, "\t"));

export const loadSettings = () => load<Settings>("settings", { hero: "badger", stopFloor: 20 });
export const saveSettings = (settings: Settings) => save("settings", settings);
export const loadTemplates = () => load<Templates>("templates", DEFAULTS);
export const saveTemplates = (templates: Templates) => save("templates", templates);
