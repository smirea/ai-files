import { itemLine, parseItem, type Item } from "./item.ts";
import { load, save } from "./list.ts";

const [command = "list", ...args] = process.argv.slice(2);
const items = load();

if (command === "list") {
	for (const item of items) console.log(itemLine(item));
} else if (command === "add" && args[0] === "--json") {
	const sent = await Bun.stdin.json() as Item[];
	save([...items, ...sent.map(({ name, from }) => ({ name, from }))]);
	console.log(`${sent.length} items added`);
} else if (command === "add" && args.length) {
	save([...items, parseItem(args.join(" "))]);
} else if (command === "done" && args.length) {
	save(items.filter((item) => item.name !== args.join(" ")));
} else {
	console.error("usage: pantry [list | add <item> | add --json | done <name>]");
	process.exit(1);
}
