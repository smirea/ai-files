export interface Item {
	name: string;
	count: number;
	cents: number;
	note?: string;
}

export interface Order {
	number: number;
	table: number;
	at: string;
	items: Item[];
}

export const orders: Order[] = await Bun.file(`${import.meta.dir}/../data/orders.json`).json();

export const total = (order: Order) => order.items.reduce((sum, item) => sum + item.count * item.cents, 0);
export const price = (cents: number) => `€${(cents / 100).toFixed(2)}`;
