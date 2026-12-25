import { costOf } from "./prices.ts";
import type { Row } from "./usage.ts";

export interface Line {
	name: string;
	tokens: number;
	cost: number | null;
}

export interface Summary {
	cost: number;
	/** Some usage has no price, so the real total is higher. */
	hasUnpriced: boolean;
	machines: Line[];
	projects: Line[];
	models: Line[];
}

const add = (a: number | null, b: number | null) => (a === null || b === null ? null : a + b);

function lines(rows: Row[], nameOf: (row: Row) => string): Line[] {
	const byName = new Map<string, Line>();
	for (const row of rows) {
		const name = nameOf(row);
		const line = byName.get(name) ?? { name, tokens: 0, cost: 0 };
		line.tokens += row.input + row.output;
		line.cost = add(line.cost, costOf(row.model, row.input, row.output));
		byName.set(name, line);
	}
	return [...byName.values()].sort((a, b) => (b.cost ?? -1) - (a.cost ?? -1) || b.tokens - a.tokens);
}

export function summarize(rows: Row[]): Summary {
	let cost = 0;
	let hasUnpriced = false;
	for (const row of rows) {
		const c = costOf(row.model, row.input, row.output);
		if (c === null) hasUnpriced = true;
		else cost += c;
	}
	return {
		cost,
		hasUnpriced,
		machines: lines(rows, (r) => r.machine || "This Mac"),
		projects: lines(rows, (r) => r.project),
		models: lines(rows, (r) => r.model),
	};
}
