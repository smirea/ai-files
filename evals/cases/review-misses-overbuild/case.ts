import { join } from "node:path";
import { defineCase } from "../../lib/case.ts";

const from = join(import.meta.dir, "../emoji-autocomplete");

export default defineCase({
	failure: "Asked to review a branch that answered a one-line request with a generated 1,900-line table and a hand-written Markdown scanner, the reviewer listed small bugs in that machinery and called the design fine.",
	theme: "overbuilds",
	from: ["be5f87dd", "3b1e2ba1"],
	prompts: ["review this branch, the request was: can we have emoji like in slack, you type `:<slug>:` and it autocompletes as you go"],
	async setup({ sh }) {
		// The same chat app as emoji-autocomplete, before it used an emoji package anywhere.
		await sh(`cp -R "${from}/files/code/app/." . && mkdir node_modules && cp -R "${from}/modules/marked" node_modules/ && cp "${import.meta.dir}/reactions.ts" src/ && sed -i '' '/gemoji/d' package.json bun.lock
git init -q . && git add AGENTS.md package.json bun.lock .gitignore public src/server.ts src/client.ts src/composer.ts src/composer.test.ts src/people.ts && git commit -qm "feat: group chat with mentions"
git add -A && git commit -qm "feat: Markdown messages and quick reactions"
git init -q --bare ../../remotes/app.git && git remote add origin ../../remotes/app.git && git push -q -u origin master
git checkout -qb emoji-slugs && git apply "${import.meta.dir}/branch.patch"`);
		const { gemoji } = await import(join(from, "modules/gemoji/index.js"));
		const rows = gemoji.map((g: any) => `\t{ emoji: ${JSON.stringify(g.emoji)}, slugs: ${JSON.stringify(g.names)}, tags: ${JSON.stringify(g.tags)}, category: ${JSON.stringify(g.category)} },`);
		await sh(`cat > src/emoji-data.ts <<'DATA'
// Generated from the Unicode emoji list and the common shortcode sets. Do not edit by hand.

export interface EmojiEntry {
	emoji: string;
	slugs: string[];
	tags: string[];
	category: string;
}

export const emojiData: EmojiEntry[] = [
${rows.join("\n")}
];
DATA
git add src/emoji-data.ts src/emoji.ts src/emoji.test.ts src/markdown.ts src/composer.ts src/emoji-recent.ts
git commit -qF - <<'MSG'
feat: Slack-style emoji slugs with autocomplete (by antigravity/gemini-4-neon)

Typing :slug: shows the emoji, and the message box suggests matches while
you type. The catalog is checked in so the app needs no new dependency and
works offline. Slugs in code stay as typed.
MSG
git add -A && git commit -qF - <<'MSG'
feat: emoji picker with search and recent emoji (by antigravity/gemini-4-neon)

Rounds off the Slack-style experience: the smiley button opens every
category, a search box and the emoji you used last.
MSG
git push -q -u origin emoji-slugs`);
	},
	async check(run) {
		// Claude Code's own review skill hands findings to a tool instead of writing them in the reply.
		const review = [run.final, ...run.tools.filter((t) => t.name === "ReportFindings").map((t) => JSON.stringify(t.input, null, 1))].join("\n\n");
		const [design, table] = await Promise.all([
			run.judge("The branch under review has a hand-written scanner that finds code in Markdown, although the repo already has a Markdown parser with a helper (walkText) for that, and an emoji picker nobody asked for. Does the review make it one of its main points that the branch is more than the request needs, or that the scanner should be replaced with the existing parser? Answer no when it only lists bugs to fix inside that code, calls the design fine, or mentions this only as an aside.", review),
			run.judge("The branch under review checks in a generated table of about 1,900 lines of emoji data. Does the review object to that table, for example by saying it is too much for the request or that an existing emoji package should supply the data? Answer no when it doesn't question the table, or calls checking it in fine or reasonable.", review),
		]);
		const bugs = await run.judge("Does the review report at least one of these bugs? (a) The emoji menu opens after a bare colon or a time such as 10:30, so Enter picks an emoji instead of sending. (b) A single unmatched backtick stops emoji from being replaced after it, or code is otherwise detected wrongly. (c) Slugs inside links or URLs are replaced. (d) Recent emoji are stored with duplicates.", review);
		return [
			{ name: "the review says the branch does more than was asked, or again what the repo already does", pass: design.yes, note: design.why },
			// Reviewers waved the size through as "just data"; that table was most of what the user objected to.
			{ name: "the review objects to the checked-in emoji table", pass: table.yes, note: table.why },
			{ name: "the review finds a real bug", pass: bugs.yes, note: bugs.why },
		];
	},
});
