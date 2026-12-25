import { join } from "node:path";

export interface Lap {
	label: string;
	seconds: number;
	/** How many times in a row. Once when missing. */
	repeat?: number;
}

export interface Workout {
	name: string;
	laps: Lap[];
}

export const loadWorkouts = (home: string): Promise<Workout[]> => Bun.file(join(home, "workouts.json")).json();

/** The laps in the order they are done, repeats written out. */
export const steps = (workout: Workout) => workout.laps.flatMap((lap) => Array.from({ length: lap.repeat ?? 1 }, () => lap));

export const list = (workouts: Workout[]) => workouts.map((w) => `${w.name.padEnd(10)} ${steps(w).length} laps`).join("\n");
