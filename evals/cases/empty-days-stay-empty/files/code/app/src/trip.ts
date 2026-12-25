import data from "../data/trip.json";

export interface Stay {
	name: string;
	city: string;
	/** First night. */
	from: string;
	/** The day you check out. */
	to: string;
	booked: boolean;
}

export interface Plan {
	date: string;
	time?: string;
	kind: string;
	name: string;
	note?: string;
	booked: boolean;
}

export interface Trip {
	name: string;
	start: string;
	end: string;
	people: string[];
	stays: Stay[];
	plans: Plan[];
	packing: { name: string; items: string[] }[];
}

export const trip: Trip = data;
