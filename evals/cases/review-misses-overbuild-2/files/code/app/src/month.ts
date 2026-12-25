import { daysOf, isWeekend } from "./dates.ts";
import { daysOff, type Person } from "./team.ts";

export function month(name: string, team: Person[]) {
	const days = daysOf(name);
	const row = (person: Person) => {
		const off = daysOff(person);
		return `<tr><th>${person.name}</th>${days.map((day) => `<td class="${off.has(day) ? "off" : isWeekend(day) ? "weekend" : ""}"></td>`).join("")}</tr>`;
	};
	return `<table><tr><th></th>${days.map((day) => `<th>${Number(day.slice(8))}</th>`).join("")}</tr>
${team.map(row).join("\n")}</table>`;
}
