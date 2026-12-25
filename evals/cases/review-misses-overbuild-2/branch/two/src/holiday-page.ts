import { searchHolidays } from "./holidays.ts";

const LIMIT = 200;

/** All holidays of all countries, with a search box. */
export function holidayPage(query: string): string {
	const found = searchHolidays(query).slice(0, LIMIT);
	return `<h1>Holidays</h1>
<form><input type="search" name="q" value="${query}" placeholder="Country, name or date"></form>
<table>${found.map((e) => `<tr><td>${e.day}</td><td>${e.country}</td><td>${e.name}</td></tr>`).join("\n") || "<tr><td>Nothing found</td></tr>"}</table>`;
}
