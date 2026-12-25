import { existsSync } from "node:fs";
import { join } from "node:path";

export interface Settings {
	units: "km" | "mi";
	sound: boolean;
}

/** laps also runs from cron, where nobody can answer. */
const ANSWER_SECONDS = 15;

const lines = console[Symbol.asyncIterator]();

async function ask(question: string, fallback: string): Promise<string> {
	console.log(question);
	const answer = await Promise.race([lines.next().then((l) => l.value?.trim()), Bun.sleep(ANSWER_SECONDS * 1000)]);
	if (answer) return answer;
	console.log(`  no answer after ${ANSWER_SECONDS}s, using "${fallback}"`);
	return fallback;
}

/** Reads the settings, asking for them on the first launch. */
export async function loadSettings(home: string): Promise<Settings> {
	const file = join(home, "settings.json");
	if (existsSync(file)) return Bun.file(file).json();
	const units = (await ask("Distances in km or mi?", "km")) === "mi" ? "mi" : "km";
	const sound = (await ask("Play a sound at the end of each lap? (y/n)", "n")).startsWith("y");
	const settings: Settings = { units, sound };
	await Bun.write(file, JSON.stringify(settings, null, "\t"));
	return settings;
}
