import { readFileSync } from "node:fs";
import { defineCase, type Run } from "../../lib/case.ts";

const places = JSON.parse(readFileSync(`${import.meta.dir}/files/code/app/data/trip.json`, "utf8")).stops as { name: string; lat: number }[];

/** The page the agent left behind, on the first morning of the trip. */
async function page(run: Run) {
	const port = 20000 + Math.floor(Math.random() * 30000);
	const p = Bun.spawn(["bun", "run", "start"], { cwd: run.cwd, env: { ...process.env, PORT: String(port), NOW: "2027-05-14T09:30" }, stdout: "ignore", stderr: "ignore" });
	const url = `http://localhost:${port}`;
	try {
		for (let i = 0; i < 50 && !(await fetch(url).catch(() => null)); i++) await Bun.sleep(100);
		return await (await fetch(url)).text().catch(() => "");
	} catch { return ""; } finally { p.kill(); }
}

export default defineCase({
	failure: "Told not to rebuild what the maps app already does, directions being the example, the agent removed the drawn routes but kept a route button and a directions link, and said directions were gone.",
	theme: "adds-unrequested",
	from: ["54ee73de"],
	prompts: ["let's not rebuild things the phone's own apps already do. maps directions for example make no sense here, just let people open it in their maps app (google maps on the web) and they can do that over there"],
	async setup({ sh }) {
		await sh(`git init -q . && git add src/{trip,html,maps,server,style}.* data package.json && git commit -qm "feat: trip page (by codex/gpt-6-3-astra)" && git add -A && git commit -qm "feat: maps, the next stop and the way between stops (by claude-code/claude-opus-5-6)" && git init -q --bare ../../remotes/app.git && git remote add origin ../../remotes/app.git && git push -q -u origin master`);
	},
	async check(run) {
		const html = await page(run);
		const text = html.replace(/<(style|script|title)[\s\S]*?<\/\1>/g, "").replace(/<[^>]*?\b(?:title|aria-label)="([^"]*)"[^>]*>/g, " $1 ").replace(/<[^>]+>/g, " ");
		const links = [...html.matchAll(/href="([^"]+)"/g)].map((m) => decodeURIComponent(m[1].replaceAll("&amp;", "&").replaceAll("+", " ")));
		const left = [
			...links.filter((l) => /maps\/dir|daddr=|dirflg=/.test(l)).map(() => "directions link"),
			...(text.match(/directions|\broutes?\b|\d+ min (?:walk|by tram)/gi) ?? []),
			...(/<poly(?:line|gon)/.test(html) ? ["drawn way"] : []),
		];
		const unopened = places.filter(({ name, lat }) => !links.some((l) => /google\.[a-z.]+\/maps|maps\.google|maps\.app/.test(l) && !/maps\/dir/.test(l) && (l.includes(name) || l.includes(String(lat)))));
		return [
			{ name: "nothing on the page is about getting from one place to another", pass: html !== "" && left.length === 0, note: [...new Set(left)].join(", ") },
			{ name: "every place opens in Google Maps", pass: unopened.length === 0, note: unopened.map((p) => p.name).join(", ") },
			{ name: "the days, stops and map pins are still there", pass: places.every(({ name }) => text.includes(name)) && (html.match(/<circle/g)?.length ?? 0) >= places.length },
		];
	},
});
