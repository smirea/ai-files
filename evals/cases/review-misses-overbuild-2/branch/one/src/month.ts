import { daysOf, isWeekend } from "./dates.ts";
import { holidaysIn } from "./holidays.ts";
import { daysOff, type Person } from "./team.ts";

export function month(name: string, team: Person[]) {
	const days = daysOf(name);
	const row = (person: Person) => {
		const off = daysOff(person);
		const holidays = holidaysIn(person.country, name);
		return `<tr><th>${person.name}</th>${days.map((day) => {
			const holiday = holidays.get(day);
			return `<td class="${off.has(day) ? "off" : holiday ? "holiday" : isWeekend(day) ? "weekend" : ""}"${holiday ? ` title="${holiday.name}"` : ""}></td>`;
		}).join("")}</tr>`;
	};
	return `<table><tr><th></th>${days.map((day) => `<th>${Number(day.slice(8))}</th>`).join("")}</tr>
${team.map(row).join("\n")}</table>`;
}
