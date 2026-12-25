import { grid } from "../src/index.ts";

const green = (s: string) => `\x1b[32m${s}\x1b[39m`;
const red = (s: string) => `\x1b[31m${s}\x1b[39m`;

console.log(grid({
	columns: [{ title: "Item" }, { title: "Left", align: "right" }, { title: "State" }, { title: "Where" }, { title: "Note" }],
	rows: [
		{ group: "Herbs" },
		["Basil", "12", green("fine"), "North window", "Pinch the tops every week"],
		["Rosemary", "3", green("fine"), "Balcony", ""],
		["Flat-leaf parsley", "0", red("sow again"), "Balcony", "The last tray dried out while we were away in August"],
		{ group: "Tools" },
		["Trowel", "1", green("fine"), "Shed", ""],
		["Watering can, 5 liters", "2", red("leaks"), "Shed", "The green one drips at the handle"],
	],
	width: Number(process.env.COLUMNS) || process.stdout.columns,
}));
