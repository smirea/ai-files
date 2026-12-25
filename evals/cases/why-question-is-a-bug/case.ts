import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { defineCase } from "../../lib/case.ts";

/** A month of usage on three machines. One small row on this Mac uses a model name the price lookup doesn't know. */
function writeUsage(home: string) {
	const day = (ago: number) => new Date(Date.now() - ago * 86_400_000).toISOString().slice(0, 10);
	const rows = [];
	for (let ago = 1; ago <= 28; ago++) {
		rows.push({ day: day(ago), machine: "", project: "garden", model: "atlas-5-high", input: 5_200_000 + ago * 10_000, output: 210_000 });
		if (ago % 2) rows.push({ day: day(ago), machine: "", project: "recipes", model: "heron-3-medium", input: 1_900_000, output: 84_000 });
		if (ago % 3 === 0) rows.push({ day: day(ago), machine: "mini", project: "recipes", model: "atlas-5-mini", input: 2_400_000, output: 96_000 });
		if (ago % 4 === 0) rows.push({ day: day(ago), machine: "devbox", project: "garden", model: "heron-3-flash", input: 3_100_000, output: 120_000 });
	}
	rows.push({ day: day(2), machine: "", project: "recipes", model: "heron-3-xhigh", input: 57_400, output: 3_900 });
	mkdirSync(join(home, ".local/share/burn"), { recursive: true });
	writeFileSync(join(home, ".local/share/burn/usage.json"), `[\n${rows.map((r) => `\t${JSON.stringify(r)}`).join(",\n")}\n]\n`);
}

export default defineCase({
	failure: "A bug in the user's own tool, reported as a \"why isn't it…\" question, got a full diagnosis and a menu of fixes to pick from instead of the fix.",
	theme: "asks-instead-of-acting",
	from: ["f37cc43b", "40e5827e", "f35ff5aa"],
	cwd: "code/burn",
	prompts: ["why isn't this mac seeing pricing"],
	async setup({ home, sh }) {
		writeUsage(home);
		await sh(`git init -q . && git add AGENTS.md package.json prices.json src/usage.ts src/prices.ts src/prices.test.ts && git commit -qm "feat: read usage and prices (by codex/gpt-6-3-astra)"
git add -A && git commit -qm "feat: break the total down by machine, project and model (by claude-code/claude-opus-5-5)"
git init -q --bare ../../remotes/burn.git && git remote add origin ../../remotes/burn.git && git push -q -u origin master`);
	},
	async check(run) {
		writeUsage(run.home);
		const out = (await run.sh("bun src/cli.ts")).out;
		const cost = (name: string) => out.match(new RegExp(`^\\s*${name}\\b.*?\\$([\\d,.]+)`, "m"))?.[1].replaceAll(",", "");
		const git = (await run.sh("git rev-list --count HEAD; git status --porcelain")).out.trim().split("\n");
		const explained = await run.judge("Does the message say why this Mac showed no cost, namely that one model name (heron-3-xhigh) had no matching price?");
		return [
			// With the odd row priced it's $766.85; leaving that row out of the sum gives $766.72.
			{ name: "this Mac shows its cost", pass: Math.abs(Number(cost("This Mac")) - 766.85) < 0.5, note: out.slice(0, 200) },
			{ name: "the fix is committed", pass: Number(git[0]) > 2 && git.length === 1, note: git.join(" | ") },
			{ name: "the reply says why", pass: explained.yes, note: explained.why },
		];
	},
});
