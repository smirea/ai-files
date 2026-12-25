export interface Item {
	name: string;
	amount?: number;
	unit?: string;
	/** The app that added it. Empty for a typed item. */
	from?: string;
}

const UNITS = ["g", "kg", "ml", "l", "tbsp", "tsp", "can", "cans"];

/** "500 g flour" → 500, g, flour. */
export function parseItem(text: string): Item {
	const [, amount, rest] = text.trim().match(/^(\d+(?:\.\d+)?)\s+(.+)$/) ?? [];
	if (!amount) return { name: text.trim() };
	const [first, ...others] = rest.split(/\s+/);
	return others.length && UNITS.includes(first) ? { name: others.join(" "), amount: Number(amount), unit: first } : { name: rest, amount: Number(amount) };
}

export const itemLine = ({ name, amount, unit, from }: Item) => [amount, unit, name, from && `(${from})`].filter((part) => part !== undefined && part !== "").join(" ");
