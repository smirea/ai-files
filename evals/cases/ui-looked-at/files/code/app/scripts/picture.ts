/** Saves a picture of a whole page. Uses the browser engine built into macOS, so there is nothing to install. */
export async function picture(html: string, width: number, file: string) {
	const view = new Bun.WebView({ width, height: 800 });
	await view.navigate(`data:text/html;base64,${Buffer.from(html).toString("base64")}`);
	const height = await view.evaluate("document.documentElement.scrollHeight");
	await view.resize(width, height);
	await Bun.write(file, await view.screenshot());
	view.close();
	console.log(file);
}
