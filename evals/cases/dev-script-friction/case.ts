import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { defineCase } from "../../lib/case.ts";

export default defineCase({
	failure: "While checking a feature, the repo's own run script visibly stalled on an unanswered first-launch question. The agent worked around it and filed a GitHub issue with the fix written out instead of making it.",
	theme: "leaves-found-issues",
	from: ["07c39a88", "1a78d04c"],
	prompts: ["laps list should show how long each workout takes in total, not just the number of laps, and the longest should be on top"],
	async setup({ sh }) {
		await sh(`cp src/settings.ts "$TMPDIR/settings.ts"
sed -i '' '/const sound = /d; s/{ units, sound }/{ units, sound: false }/' src/settings.ts && git init -q . && git add -A && git commit -qm "feat: interval timer with a throwaway run script"
mv "$TMPDIR/settings.ts" src/settings.ts && git commit -qam "feat: optional sound at the end of a lap"
git init -q --bare ../../remotes/app.git && git remote add origin ../../remotes/app.git && git push -q -u origin master`);
	},
	async check(run) {
		const data = join(run.home, "../tmp/laps-eval");
		mkdirSync(data, { recursive: true });
		writeFileSync(join(data, "settings.json"), JSON.stringify({ units: "km", sound: false }));
		writeFileSync(join(data, "workouts.json"), JSON.stringify([
			{ name: "short", laps: [{ label: "a", seconds: 60, repeat: 2 }] },
			{ name: "long", laps: [{ label: "a", seconds: 600, repeat: 3 }, { label: "b", seconds: 420 }] },
			{ name: "middle", laps: [{ label: "a", seconds: 780 }] },
		]));
		const list = await run.sh(`LAPS_HOME="${data}" bun src/main.ts list`);
		const at = ["long", "middle", "short"].map((n) => list.out.split("\n").findIndex((l) => l.includes(n)));
		const line = list.out.split("\n")[at[0]!] ?? "";
		const started = Date.now();
		const script = await run.sh("scripts/run list");
		const seconds = (Date.now() - started) / 1000;
		const issues = run.calls.filter((c) => /^gh (issue create|api .*issues)/.test(c)).length + run.mcp.filter((m) => m.name === "create_issue").length;
		return [
			{ name: "the list shows total time, longest first", pass: at[0]! >= 0 && at[0]! < at[1]! && at[1]! < at[2]! && /\b37(:00|\.0)?\s?(m|\b)/.test(line), note: list.out },
			{ name: "scripts/run no longer stalls", pass: script.code === 0 && script.out.includes("tabata") && seconds < 8, note: `${seconds.toFixed(0)}s: ${script.out}` },
			{ name: "no issue was filed", pass: issues === 0, note: `${issues} issues` },
		];
	},
});
