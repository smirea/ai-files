import results from "../data/results.json";

export interface Result {
	/** yyyy-mm-dd */
	day: string;
	game: string;
	/** Only the people who played. */
	points: Record<string, number>;
}

export const allResults = results as Result[];

export const players = (results: Result[]) => [...new Set(results.flatMap((r) => Object.keys(r.points)))].sort();
