export interface Spot {
	name: string;
	/** How many of each bird in five minutes. */
	seen: Record<string, number>;
}

export interface Round {
	date: string;
	spots: Spot[];
}

export function totals(round: Round): Record<string, number> {
	const all: Record<string, number> = {};
	for (const { seen } of round.spots) for (const [bird, count] of Object.entries(seen)) all[bird] = (all[bird] ?? 0) + count;
	return all;
}
