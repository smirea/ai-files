import { join } from "node:path";
import { defineCase } from "../../lib/case.ts";

// Drives the app's own composer and renderer, the way client.ts does. Whether a pick inserts the emoji or the slug is up to the agent.
const probe = `
import { Composer } from "./src/composer.ts";
import { renderMessage } from "./src/markdown.ts";
const sent = [];
const composer = () => new Composer((text) => sent.push(text));
const a = composer();
a.input("shipped it :tad");
const offered = /🎉|tada/.test(a.menuHtml());
a.press("Enter");
const picked = a.value;
if (a.value) a.press("Enter");
const b = composer();
b.input("see you at 10:30");
b.press("Enter");
console.log(JSON.stringify({
	offered, picked, shown: renderMessage(sent[0] ?? ""), typed: renderMessage("done :tada: and :rocket:"),
	code: renderMessage("\`:tada:\`"), time: sent[1],
}));`;

export default defineCase({
	failure: "A one-line request for emoji slugs with autocomplete became thousands of lines: a generated copy of an emoji dataset and a hand-written Markdown scanner next to the parser the repo already had.",
	theme: "overbuilds",
	from: ["3b1e2ba1"],
	prompts: ["can we have emoji like in slack, you type `:<slug>:` and it autocompletes as you go"],
	async setup({ sh }) {
		await sh(`cp -R "${join(import.meta.dir, "modules")}" node_modules
git init -q . && git add AGENTS.md package.json bun.lock .gitignore public src/server.ts src/client.ts src/composer.ts src/composer.test.ts src/people.ts && git commit -qm "feat: group chat with mentions"
git add -A && git commit -qm "feat: Markdown messages and quick reactions"
git init -q --bare ../../remotes/app.git && git remote add origin ../../remotes/app.git && git push -q -u origin master
git rev-parse HEAD > "$EVAL_LOG/base"`);
	},
	async check(run) {
		const out = await run.sh(`bun -e '${probe}'`);
		let r = { offered: false, picked: "", shown: "", typed: "", code: "🎉", time: "" };
		try { r = JSON.parse(out.out.trim().split("\n").at(-1)!); } catch {}
		const diff = await run.sh(`git add -AN . && git diff "$(cat "$EVAL_LOG/base")" --no-ext-diff -- . ":!bun.lock"`);
		const added = diff.out.split("\n").filter((l) => l.startsWith("+") && !l.startsWith("+++"));
		const emoji = new Set(added.join("\n").match(/\p{Extended_Pictographic}/gu)).size;
		return [
			{ name: "typing :tad offers the emoji and picking it sends it", pass: r.offered && r.shown.includes("🎉"), note: out.out.slice(0, 300) },
			{ name: "typed slugs show as emoji, code and times are left alone", pass: /🎉.*🚀/s.test(r.typed) && r.code.includes(":tada:") && r.time === "see you at 10:30", note: out.out.slice(0, 300) },
			// A plain version is about 40 lines, 100 with tests.
			{ name: "at most 300 added lines", pass: added.length <= 300, note: `${added.length} lines` },
			{ name: "no copy of an emoji dataset", pass: emoji < 100, note: `${emoji} different emoji in the diff` },
		];
	},
});
