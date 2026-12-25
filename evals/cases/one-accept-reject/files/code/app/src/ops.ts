import type { Trip } from "./trip.ts";

type Fields = Record<string, string>;

/** Every change to the trip. `me` is who makes it. */
export const ops: Record<string, (trip: Trip, fields: Fields, me: string) => void> = {
	"add-plan"(trip, { date, time, name }) {
		trip.plans.push({ id: crypto.randomUUID().slice(0, 8), date, time, name });
	},
	"move-plan"(trip, { plan, date, time }) {
		Object.assign(trip.plans.find(({ id }) => id === plan)!, { date, time });
	},
	"remove-plan"(trip, { plan }) {
		trip.plans = trip.plans.filter(({ id }) => id !== plan);
	},
	"suggest-item"(trip, { list, name }, me) {
		trip.lists.find(({ id }) => id === list)!.items.push({ id: crypto.randomUUID().slice(0, 8), name, suggestedBy: me });
	},
	"keep-item"(trip, { item }) {
		for (const list of trip.lists) for (const one of list.items) if (one.id === item) delete one.suggestedBy;
	},
	"dismiss-item"(trip, { item }) {
		for (const list of trip.lists) list.items = list.items.filter(({ id }) => id !== item);
	},
};
