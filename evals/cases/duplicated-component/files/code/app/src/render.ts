import { renderChannel } from "./channel.ts";

const file = process.argv[2];
if (!file) {
	console.error("usage: bun run render <messages.json>");
	process.exit(2);
}
const css = await Bun.file(new URL("styles.css", import.meta.url)).text();
const channel = await Bun.file(file).json();
console.log(`<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<title>#${channel.name}</title>
<style>${css}</style>
${renderChannel(channel)}
</html>`);
