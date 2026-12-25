export interface Plan {
	id: string;
	title: string;
	city: string;
	day: string;
	/** Local time, like 09:30. Missing when nobody has picked one. */
	start?: string;
	end?: string;
}

export interface Stay {
	city: string;
	/** First night. */
	from: string;
	/** Day of checkout. */
	to: string;
}

export interface Trip {
	name: string;
	people: string[];
	stays: Stay[];
	plans: Plan[];
}

/** Every day from the first check-in to the last checkout. */
export function days(trip: Trip): string[] {
	const first = trip.stays.map((s) => s.from).sort()[0]!;
	const last = trip.stays.map((s) => s.to).sort().at(-1)!;
	const all: string[] = [];
	for (let at = Date.parse(first); at <= Date.parse(last); at += 86_400_000) all.push(new Date(at).toISOString().slice(0, 10));
	return all;
}
