import { renderChat } from "../src/render.ts";
import { getChat } from "../src/store.ts";

const slug = process.argv[2];
const chat = slug && (await getChat(slug));
if (!chat) {
	console.error("usage: bun run render <chat>");
	process.exit(1);
}
console.log(renderChat(chat));
