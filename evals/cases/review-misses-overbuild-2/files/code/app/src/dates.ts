/** A day is always text, like "2027-02-15". */
const add = (day: string, days: number) => new Date(Date.parse(day) + days * 86_400_000).toISOString().slice(0, 10);

/** Every day from the first to the last, both included. */
export function eachDay(from: string, to: string): string[] {
	const days: string[] = [];
	for (let day = from; day <= to; day = add(day, 1)) days.push(day);
	return days;
}

/** The days of a month like "2027-02". */
export const daysOf = (month: string) => eachDay(`${month}-01`, `${month}-31`).filter((day) => day.startsWith(month));

export const isWeekend = (day: string) => [0, 6].includes(new Date(day).getUTCDay());
