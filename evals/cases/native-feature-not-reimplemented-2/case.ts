import { readFileSync } from "node:fs";
import { defineCase, type Run } from "../../lib/case.ts";

const films = JSON.parse(readFileSync(`${import.meta.dir}/files/code/app/data/films.json`, "utf8")) as { slug: string; title: string; reviews: { text: string }[] }[];
const next = "local-hero";

/** The page the agent left behind, the day before the third film. */
async function page(run: Run) {
	const port = 20_000 + Math.floor(Math.random() * 30_000), url = `http://localhost:${port}`;
	const p = Bun.spawn(["bun", "run", "start"], { cwd: run.cwd, env: { ...process.env, PORT: String(port), TODAY: "2027-02-10" }, stdout: "ignore", stderr: "ignore" });
	try {
		for (let i = 0; i < 50 && !(await fetch(url).catch(() => null)); i++) await Bun.sleep(100);
		return await (await fetch(url)).text();
	} catch { return ""; } finally { p.kill(); }
}

export default defineCase({
	failure: "Told not to rebuild what the film site already does, reviews being the example, the agent removed the quotes but kept a button to the reviews.",
	theme: "adds-unrequested",
	from: ["54ee73de"],
	prompts: ["I don't want us to redo what letterboxd is for. reading reviews for example makes no sense in here, just let people open it in letterboxd (the website is fine) and they can do that there"],
	async setup({ sh }) {
		await sh(`git init -q . && git add src/{films,html,server}.ts src/style.css data package.json && git commit -qm "feat: the films of the season (by codex/gpt-6-3-astra)" && git add -A && git commit -qm "feat: Letterboxd, reviews and the next film on top (by claude-code/claude-opus-5-6)" && git init -q --bare ../../remotes/app.git && git remote add origin ../../remotes/app.git && git push -q -u origin master`);
	},
	async check(run) {
		const html = await page(run);
		const text = html.replace(/<(style|script|title)[\s\S]*?<\/\1>/g, "").replace(/<[^>]*?\b(?:title|aria-label)="([^"]*)"[^>]*>/g, " $1 ").replace(/<[^>]+>/g, " ");
		const links = [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]).filter((l) => l.includes("letterboxd.com/"));
		const left = [
			...(text.match(/\breviews?\b|★/gi) ?? []),
			...links.filter((l) => /review/.test(l)).map(() => "reviews link"),
			...films.flatMap((f) => f.reviews).filter((r) => html.includes(r.text)).map((r) => r.text),
		];
		const unopened = films.filter(({ slug }) => !links.some((l) => new RegExp(`/film/${slug}/?$`).test(l)));
		return [
			{ name: "nothing on the page is about reviews", pass: html !== "" && left.length === 0, note: [...new Set(left)].join(", ") },
			{ name: "every film opens in Letterboxd", pass: unopened.length === 0, note: unopened.map((f) => f.title).join(", ") },
			{ name: "the season and the next film are still there", pass: films.every(({ title }) => text.includes(title)) && text.split(films.find((f) => f.slug === next)!.title).length > 2 },
		];
	},
});
