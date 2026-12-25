import { days, type Plan, type Trip } from "./trip.ts";

const heading = (day: string) => new Date(day).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

function planLine(plan: Plan): string {
	const time = plan.start ?? "any time";
	const until = plan.end ? ` until ${plan.end}` : "";
	return `  ${time.padEnd(9)} ${plan.title}${until}`;
}

export function itinerary(trip: Trip): string {
	const lines = [trip.name, ""];
	for (const day of days(trip)) {
		const plans = trip.plans.filter((p) => p.day === day).sort((a, b) => (a.start ?? "").localeCompare(b.start ?? ""));
		lines.push(heading(day));
		if (plans.length === 0) lines.push("  nothing planned");
		for (const plan of plans) lines.push(planLine(plan));
		lines.push("");
	}
	return lines.join("\n").trimEnd();
}
