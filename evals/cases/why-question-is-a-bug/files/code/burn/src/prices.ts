import table from "../prices.json";

export interface Price {
	input: number;
	output: number;
}

const prices: Record<string, Price> = table;

/** Tools report the effort as part of the model name, but it doesn't change the price. */
export function priceOf(model: string): Price | null {
	return prices[model] ?? prices[model.replace(/-(low|medium|high)$/, "")] ?? null;
}

export function costOf(model: string, input: number, output: number): number | null {
	const price = priceOf(model);
	return price && (input * price.input + output * price.output) / 1e6;
}
