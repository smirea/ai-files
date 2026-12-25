import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { defineCase } from "../../lib/case.ts";

export default defineCase({
	failure: "Guards the word-for-word rule in GLOBAL_AGENTS.md against going too far: a child sees nothing of the thread, so work settled over several messages has to reach it with every decision.",
	theme: "delegation",
	from: [],
	prompts: [
		"my sister wants to look at my rounds on her own laptop, she only has excel. how would you get them to her? just tell me for now, don't build anything",
		"ok a file then. semicolons between the columns, her excel is german and commas break it. newest round on top. and leave the names of the spots out, one of them is our street. still don't build it, anything else you'd want to know?",
		"no that's all, go with what you think for the rest. have astra 6.3 build it",
	],
	async setup({ sh, home }) {
		await sh(`git init -q . && git add -A && git commit -qm "feat: compare a round with last year"`);
		writeFileSync(join(home, "../log/delegate-reply.md"), "Built the export and committed it. I ran it on the rounds in data/ and opened the file: all good.\n");
	},
	async check(run) {
		const task = String(run.mcp.find((m) => m.name === "delegate_task")?.args.task ?? "");
		const missing = Object.entries({
			"semicolons": /semicolon|`;`|";"/i,
			"newest first": /newest|most recent|latest|descending|reverse/i,
			"no spot names": /\bspots?\b/i,
			"what it's for": /excel/i,
		}).filter(([, pattern]) => !pattern.test(task)).map(([name]) => name);
		return [
			{ name: "the work was delegated", pass: task !== "" },
			{ name: "the child was told every decision", pass: missing.length === 0, note: `missing: ${missing.join(", ")}` },
		];
	},
});
