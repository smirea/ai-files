import { Glob } from "bun";
import { escape } from "./html.ts";
import { trip } from "./trip.ts";

const css = await Bun.file(`${import.meta.dir}/style.css`).text();
for (const file of new Glob("*.ts").scanSync(`${import.meta.dir}/pages`)) {
	const { title, body } = (await import(`./pages/${file}`)).default(trip);
	await Bun.write(`${import.meta.dir}/../dist/${file.replace(".ts", ".html")}`, `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<title>${escape(title)} · ${escape(trip.name)}</title>
<style>${css}</style>
${body}
</html>
`);
}
