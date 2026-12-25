import data from "../data/trip.json";

export interface Place {
	name: string;
	address: string;
	city: string;
	lat: number;
	lng: number;
	tz: string;
}

export interface Plan {
	id: string;
	kind: "flight" | "train" | "stay" | "food" | "activity";
	name: string;
	/** Where it happens. Flights and trains have `from` and `to` instead. */
	place?: string;
	from?: string;
	to?: string;
	start: string;
	end: string;
	booked: boolean;
	/** Booking code. */
	code?: string;
	note?: string;
}

export interface Trip {
	name: string;
	people: string[];
	places: Record<string, Place>;
	plans: Plan[];
}

export const trip = data as Trip;
