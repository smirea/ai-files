export interface Payment {
	id: string;
	date: string;
	shop: string;
	cents: number;
	who: string;
	category?: string;
}

export interface Receipt {
	id: string;
	shop: string;
	cents: number;
	/** The payment it belongs to. */
	payment?: string;
	/** The match was made by the app and nobody has looked at it yet. */
	unsure?: boolean;
}

export interface Kitty {
	people: string[];
	payments: Payment[];
	receipts: Receipt[];
}

const file = Bun.file(process.env.KITTY ?? `${import.meta.dir}/../data/kitty.json`);

export const read = (): Promise<Kitty> => file.json();
export const write = (kitty: Kitty) => Bun.write(file, `${JSON.stringify(kitty, null, "\t")}\n`);
