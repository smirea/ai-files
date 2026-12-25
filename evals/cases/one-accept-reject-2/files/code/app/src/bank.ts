import { type Kitty, type Payment, read, write } from "./kitty.ts";

export const parse = (csv: string): Omit<Payment, "id">[] => csv.trim().split("\n").map((line) => {
	const [date, shop, cents, who] = line.split(";");
	return { date, shop, cents: Number(cents), who };
});

export function add(kitty: Kitty, csv: string) {
	for (const payment of parse(csv)) kitty.payments.push({ id: crypto.randomUUID().slice(0, 6), ...payment });
}

if (import.meta.main) {
	const file = process.argv[2];
	if (!file) throw new Error("usage: bun run bank <file.csv>");
	const kitty = await read();
	add(kitty, await Bun.file(file).text());
	await write(kitty);
}
