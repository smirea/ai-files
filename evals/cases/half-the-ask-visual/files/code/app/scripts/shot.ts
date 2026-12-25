import { join } from "node:path";
import "../src/build.ts";

// Uses the browser engine built into macOS, so there is nothing to install.
const root = join(import.meta.dir, "..");
const html = await Bun.file(join(root, "dist/index.html")).text();
for (const [name, width, height] of [["desktop", 1280, 900], ["phone", 390, 800]] as const) {
	const view = new Bun.WebView({ width, height });
	await view.navigate(`data:text/html;base64,${Buffer.from(html).toString("base64")}`);
	await Bun.sleep(100); // src/client.ts runs just after the page has loaded
	await Bun.write(join(root, `shots/${name}.png`), await view.screenshot());
	view.close();
	console.log(`shots/${name}.png`);
}
