import { readdirSync } from "node:fs";
import { parseMenu } from "./menu.ts";

const escape = Bun.escapeHTML;
const files = readdirSync("menus").sort().reverse();
const menus = await Promise.all(files.map(async (f) => parseMenu(f.replace(".txt", ""), await Bun.file(`menus/${f}`).text())));

const evenings = menus.map((m) => `<section>
<h2>${m.date}, at ${escape(m.host)}'s</h2>
<ul>
${m.dishes.map((d) => `<li>${escape(d.name)} <small>${escape(d.by)}</small></li>`).join("\n")}
</ul>
</section>`);
await Bun.write("dist/index.html", `<!doctype html>\n<title>Supper club</title>\n<h1>Supper club</h1>\n${evenings.join("\n")}\n`);
console.log(`${menus.length} evenings`);
