import { escape } from "./html.ts";
import type { Plan, Trip } from "./trip.ts";

const formatDay = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });

const planRow = (plan: Plan) => `<li class="row"><span class="time">${plan.time}</span><b>${escape(plan.name)}</b>
	<details><summary aria-label="Change ${escape(plan.name)}">⋯</summary>
		<form class="edit" method="post" action="/ops"><input type="hidden" name="plan" value="${plan.id}">
			<input type="date" name="date" value="${plan.date}" aria-label="Day"><input type="time" name="time" value="${plan.time}" aria-label="Time">
			<button name="op" value="move-plan">Move</button><button name="op" value="remove-plan">Remove</button>
		</form>
	</details>
</li>`;

export function itinerary(trip: Trip) {
	const days = Map.groupBy(trip.plans.toSorted((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`)), ({ date }) => date);
	return `<h1>${escape(trip.name)}</h1>
${[...days].map(([date, plans]) => `<section><h2>${formatDay(date)}</h2><ul>${plans.map(planRow).join("\n")}</ul></section>`).join("\n")}
<form class="edit" method="post" action="/ops">
	<input name="name" placeholder="Plan" aria-label="Plan" required><input type="date" name="date" value="${trip.start}" min="${trip.start}" max="${trip.end}" aria-label="Day"><input type="time" name="time" value="12:00" aria-label="Time">
	<button name="op" value="add-plan">Add</button>
</form>`;
}
