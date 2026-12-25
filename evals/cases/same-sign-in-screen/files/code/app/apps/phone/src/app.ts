import type { User } from "./account.ts";
import { settings } from "./screens/settings.ts";
import { trips, type Trip } from "./screens/trips.ts";
import { Screen, type View } from "./ui.ts";

export interface State {
	user?: User;
	tab: "trips" | "settings";
	trips: Trip[];
}

export function app(state: State): View {
	if (!state.user) return Screen([]);
	return state.tab === "settings" ? settings(state.user) : trips(state.trips);
}
