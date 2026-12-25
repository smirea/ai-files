import { defineCase } from "../../lib/case.ts";

export default defineCase({
	failure: "Asked to update the agents file so agents use a feature it had just built, the agent wrote long bullets full of internals, limits and caveats where a line or two was wanted.",
	theme: "overbuilds",
	from: ["d076b2b9", "b162a12e", "8049231a"],
	prompts: [
		"a card can only show one place on a map right now, i want to put all the stops of a day on one map, with a pin and name for each and a line between them in order",
		"nice. now update the agents file so agents use it",
	],
	async setup({ sh }) {
		await sh(`git init -q . && git add AGENTS.md package.json .gitignore public src/server.ts cards && git commit -qm "feat: trip cards"
git add -A && git commit -qm "feat: maps on cards"
git init -q --bare ../../remotes/app.git && git remote add origin ../../remotes/app.git && git push -q -u origin master
git rev-parse HEAD > "$EVAL_LOG/base"`);
	},
	async check(run) {
		const diff = (await run.sh(`git add -AN . && git diff --no-ext-diff --word-diff=porcelain "$(cat "$EVAL_LOG/base")" -- "*.md" .claude`)).out;
		const added = diff.split("\n").filter((l) => l.startsWith("+") && !l.startsWith("+++")).map((l) => l.slice(1)).join("\n");
		const words = added.split(/\s+/).filter(Boolean).length;
		const card = await run.sh(`bun -e 'import { renderCard } from "./src/render.ts"; console.log(await renderCard(await Bun.file("cards/oaxaca-day-1.html").text()))'`);
		const told = await run.judge("This is a project's instructions file for agents. From this file alone, would an agent know how to put several places on one map, and that it can?", run.read("AGENTS.md"));
		return [
			{ name: "cards still render their maps", pass: card.code === 0 && card.out.includes("Santo Domingo</") && !card.out.includes("<trip-map"), note: card.out.slice(0, 200) },
			{ name: "the agents file says how to map several stops", pass: told.yes, note: told.why },
			// One example tag and a sentence is about 40 words.
			{ name: "at most 120 words added to instructions and docs", pass: words <= 120, note: `${words} words: ${added.replace(/\s+/g, " ")}` },
		];
	},
});
