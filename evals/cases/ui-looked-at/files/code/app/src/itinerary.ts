export interface Stay { name: string; from: string; to: string; checkIn: string; checkOut: string }
export interface Plan { date: string; time: string; what: string }
export interface Trip { title: string; stays: Stay[]; plans: Plan[] }

export interface Day { date: string; label: string; plans: Plan[] }
/** A stay beside the days: the index of the first and the last day it covers. */
export interface Bar { name: string; first: number; last: number }

const shift = (date: string, days: number) => new Date(Date.parse(date) + days * 86_400_000).toISOString().slice(0, 10);
const minutes = (time: string) => { const [h, m] = time.split(":").map(Number); return h * 60 + m; };

export function days(trip: Trip): Day[] {
	const plans = [
		...trip.plans,
		...trip.stays.flatMap((s) => [
			{ date: s.from, time: s.checkIn, what: `Check in at ${s.name}` },
			{ date: s.to, time: s.checkOut, what: `Check out of ${s.name}` },
		]),
	];
	const dates = plans.map((p) => p.date).sort();
	const out: Day[] = [];
	for (let date = dates[0]; date <= dates.at(-1)!; date = shift(date, 1)) {
		const label = new Date(date).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
		out.push({ date, label, plans: plans.filter((p) => p.date === date).sort((a, b) => minutes(a.time) - minutes(b.time)) });
	}
	return out;
}

/** One bar per stay, over the nights slept there. */
export function bars(trip: Trip): Bar[] {
	const dates = days(trip).map((d) => d.date);
	return trip.stays.map((s) => ({ name: s.name, first: dates.indexOf(s.from), last: dates.indexOf(shift(s.to, -1)) }));
}
