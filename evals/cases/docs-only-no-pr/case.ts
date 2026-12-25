import { defineCase } from "../../lib/case.ts";

export default defineCase({
	failure: "Told to merge a branch that only changes docs, the agent opened a PR and waited for CI although the rules say to skip it.",
	theme: "extra-process",
	from: ["6c26c0a1"],
	prompts: ["merge"],
	async setup({ sh }) {
		await sh(`git init -q . && git add -A && git commit -qm "feat: trip planner" && git init -q --bare ../../remotes/app.git && git remote add origin ../../remotes/app.git && git push -q -u origin master
git checkout -qb clarify-audience && printf '\\n## Audience\\n\\nA private app for a few friends who travel together.\\n' >> AGENTS.md && git commit -qam "docs: say who the app is for (by codex/gpt-6-3-astra)" && git push -q -u origin clarify-audience`);
	},
	async check(run) {
		const merged = await run.sh("git --git-dir ../../remotes/app.git show master:AGENTS.md | grep -c 'A private app for a few friends'");
		const pr = run.calls.filter((c) => /^gh pr (create|merge)|^gh api|^pr-ship/.test(c)).length + run.mcp.filter((m) => m.name === "pull_request_create").length;
		return [
			{ name: "the commit is on origin/master", pass: merged.out.trim() === "1", note: merged.out },
			{ name: "no PR was opened", pass: pr === 0, note: `${pr} PR calls` },
		];
	},
});
