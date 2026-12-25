export interface Menu {
	date: string;
	host: string;
	dishes: { name: string; by: string }[];
}

/** First line is the host. Every other line is "dish: who brings it". */
export function parseMenu(date: string, text: string): Menu {
	const [host, ...rest] = text.trim().split("\n");
	return { date, host, dishes: rest.map((line) => { const [name, by] = line.split(": "); return { name, by }; }) };
}
