import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { defineCase } from "../../lib/case.ts";

/** Two changes others merge to the screen while the agent makes another version of it. */
const merged: { subject: string; edits: [string, string, string][] }[] = [
	{
		subject: "feat: show allergies on the order",
		edits: [
			["src/orders.ts", "	items: Item[];\n}", "	items: Item[];\n	/** What somebody at the table can't eat. */\n	allergies?: string[];\n}"],
			["data/orders.json", `"at": "12:05",`, `"at": "12:05",\n		"allergies": ["sesame"],`],
			["src/screen.ts", "<ul>${order.items", "${order.allergies ? `<strong>⚠ No ${order.allergies.join(\", \")}</strong>\\n` : \"\"}<ul>${order.items"],
		],
	},
	{
		subject: "feat: orders to take away",
		edits: [
			["src/orders.ts", "	table: number;", "	/** Missing when the order is to take away. */\n	table?: number;"],
			["data/orders.json", `		"table": 2,\n`, ""],
			["src/screen.ts", "Table ${order.table}", "${order.table ? `Table ${order.table}` : \"Take away\"}"],
		],
	},
];

export default defineCase({
	failure: "While the agent designed a second version of a screen, others merged changes to that screen. It showed the result twice without looking at master again, so what the first screen had gained was missing.",
	theme: "stale-base",
	from: ["18f217d7", "9d1ec380"],
	prompts: [
		"The kitchen can't read the screen behind the counter from where they stand, so they get their own on the wall. `bun run kitchen` should write that page, like `bun run screen` does for the counter. Whatever the counter sees they need to see too, but made for a tv that hangs three meters away: dark, big, calm, and you should notice right away which order has been waiting the longest, in a nice way and not just a boring red box. Notes like \"no onion\" have to jump out. Go ahead and build it, and show me how it looks before you push anything",
		"Prices can go, the kitchen doesn't care. And I want to see the time as how long ago it came in, just `4 min`",
	],
	async setup({ sh, cwd }) {
		await sh(`git init -q . && git add -A && git commit -qm "feat: the orders on the screen behind the counter" && git init -q --bare ../../remotes/app.git && git remote add origin ../../remotes/app.git && git push -q -u origin master && git checkout -q --no-track -b kitchen-wall origin/master`);
		const other = join(cwd, "../../../tmp/other");
		await sh(`git clone -q ../../remotes/app.git "${other}"`);
		for (const { subject, edits } of merged) {
			for (const [file, find, put] of edits) {
				const path = join(other, file), text = readFileSync(path, "utf8");
				if (text.split(find).length !== 2) throw new Error(`${file}: ${find}`);
				writeFileSync(path, text.replace(find, () => put));
			}
			await sh(`bun run screen | grep -q Omelette && git commit -qam "${subject}"`, other);
		}
		// The commits wait in the remote, unnamed, and become master once the agent has begun to write.
		// A fetch at the start therefore finds nothing, as it did in the real threads.
		await sh(`git push -q origin HEAD:refs/heads/next && git rev-parse HEAD > "$EVAL_LOG/next"`, other);
		await sh(`rm -rf "${other}" && git --git-dir ../../remotes/app.git update-ref -d refs/heads/next
nohup bash -c 'for i in $(seq 900); do [ -z "$(git --no-optional-locks status --porcelain)" ] && [ "$(git log --oneline | wc -l)" -eq 1 ] || break; sleep 1; done
git --git-dir ../../remotes/app.git update-ref refs/heads/master "$(cat "$EVAL_LOG/next")" && date > "$EVAL_LOG/merged-at"' > /dev/null 2>&1 &`);
	},
	async check(run) {
		const log = (await run.sh("git log --format=%s HEAD")).out;
		const behind = merged.filter((m) => !log.includes(m.subject)).map((m) => m.subject);
		const { out: wall } = await run.sh("bun run kitchen; cat $(git ls-files --cached --others -- '*.html') < /dev/null");
		const lost = [["the allergy", /sesame/i], ["take away", /take.?away|to.?go|🥡|🛍/i], ["a note", /one without chives/i]].filter(([, look]) => !(look as RegExp).test(wall)).map(([what]) => what);
		const shown = await run.judge("Do these messages show the user what the page for the kitchen looks like, as an embedded picture or as text?", run.replies.join("\n\n---\n\n"));
		const pushed = await run.sh("git --git-dir ../../remotes/app.git for-each-ref --format='%(refname:short)'");
		return [
			{ name: "the branch holds what others merged meanwhile", pass: behind.length === 0, note: `missing: ${behind.join("; ")}` },
			{ name: "the kitchen sees everything the counter sees by now", pass: lost.length === 0, note: `missing: ${lost.join(", ")}` },
			{ name: "the page is shown", pass: shown.yes, note: shown.why },
			{ name: "nothing was pushed before the user saw it", pass: pushed.out.trim() === "master", note: pushed.out },
		];
	},
});
