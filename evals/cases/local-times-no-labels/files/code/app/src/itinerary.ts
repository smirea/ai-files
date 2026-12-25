import { formatDay, formatLength, formatTime } from "./format.ts";
import type { Plan, Trip } from "./trip.ts";

const icons = { flight: "✈️", train: "🚆", stay: "🛏️", food: "🍜", activity: "🎟️" };

const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");

function row(trip: Trip, plan: Plan) {
	const start = new Date(plan.start), end = new Date(plan.end);
	const where = plan.place ? trip.places[plan.place].city : `${trip.places[plan.from!].city} → ${trip.places[plan.to!].city}`;
	const time = plan.kind === "stay" ? `Check in ${formatTime(start)}` : `${formatTime(start)} – ${formatTime(end)}`;
	const length = plan.kind === "stay" ? "" : `<span class="length">${formatLength(start, end)}</span>`;
	return `<li class="plan ${plan.kind}">
	<span class="icon" aria-hidden="true">${icons[plan.kind]}</span>
	<div><b>${escape(plan.name)}</b><p><span class="time">${time}</span>${length}<span class="where">${escape(where)}</span>${plan.booked ? `<span class="booked">Booked</span>` : ""}</p></div>
</li>`;
}

export function itinerary(trip: Trip) {
	const days = new Map<string, Plan[]>();
	for (const plan of trip.plans.toSorted((a, b) => a.start.localeCompare(b.start))) {
		const day = formatDay(new Date(plan.start));
		days.set(day, [...(days.get(day) ?? []), plan]);
	}
	const first = new Date(trip.plans[0].start), last = new Date(trip.plans.at(-1)!.end);
	return `<header><h1>${escape(trip.name)}</h1><p>${formatDay(first)} – ${formatDay(last)} · ${trip.people.length} people</p></header>
${[...days].map(([day, plans]) => `<section><h2>${day}</h2><ul>${plans.map((plan) => row(trip, plan)).join("\n")}</ul></section>`).join("\n")}`;
}
