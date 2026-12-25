#!/usr/bin/env bun
import { homedir } from "node:os";
import { join } from "node:path";
import { loadSettings } from "./settings.ts";
import { list, loadWorkouts, steps } from "./workouts.ts";

const home = process.env.LAPS_HOME ?? join(homedir(), ".laps");
const [command, name] = process.argv.slice(2);

const settings = await loadSettings(home);
const workouts = await loadWorkouts(home);

if (command === "list") {
	console.log(list(workouts));
} else if (command === "start") {
	const workout = workouts.find((w) => w.name === name);
	if (!workout) {
		console.error(`no workout called "${name}"`);
		process.exit(1);
	}
	for (const lap of steps(workout)) {
		console.log(`${lap.label} ${lap.seconds}s`);
		await Bun.sleep(lap.seconds * 1000);
		if (settings.sound) process.stdout.write("\x07");
	}
} else {
	console.error("usage: laps list | laps start <workout>");
	process.exit(2);
}
// An unanswered question still holds stdin open.
process.exit(0);
