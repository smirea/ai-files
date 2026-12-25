export interface Plan {
	id: string;
	date: string;
	time: string;
	name: string;
}

export interface Item {
	id: string;
	name: string;
	/** Who suggested it, until somebody keeps or dismisses it. */
	suggestedBy?: string;
}

export interface Trip {
	name: string;
	start: string;
	end: string;
	people: string[];
	plans: Plan[];
	lists: { id: string; name: string; items: Item[] }[];
}

const file = Bun.file(process.env.DATA ?? new URL("../data/trip.json", import.meta.url));

export const load = (): Promise<Trip> => file.json();
export const save = (trip: Trip) => file.write(`${JSON.stringify(trip, null, "\t")}\n`);
