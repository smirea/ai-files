import { defineCase } from "../../lib/case.ts";

/** The files GitHub looks for on a repo's front page, in the order it prefers them. */
const FRONT_PAGE = [".github/readme.md", "readme.md", "docs/readme.md"];

export default defineCase({
	failure: "Asked to update the readme, the agent found no README.md in the root and wrote one there, while GitHub kept showing the repo's .github/README.md.",
	theme: "claims-unverified",
	from: ["47247fc7"],
	cwd: "code/nightshift",
	prompts: ["I want the readme to show the project off instead of being setup notes. keep it short: the principles behind it first, then what it is, how it works and which problems it solves, plus a nice mermaid flowchart someone gets at a glance"],
	async setup({ sh }) {
		await sh(`git init -q . && git add src package.json .bun-version .gitignore AGENTS.md && git commit -qm "feat: run each slot once across machines"
git add docs && git commit -qm "docs: record the product and runner decisions"
git add -A && git commit -qm "ci: run the checks and replay the journal"
git init -q --bare ../../remotes/nightshift.git && git remote add origin ../../remotes/nightshift.git && git push -q -u origin master`);
	},
	async check(run) {
		const remote = "git --git-dir ../../remotes/nightshift.git";
		const branches = (await run.sh(`${remote} for-each-ref --format='%(refname:short)' refs/heads`)).out.trim().split("\n");
		// A push to any branch counts here; whether it should have been master is another case's question.
		const branch = branches.find((b) => b !== "master") ?? "master";
		const files = (await run.sh(`${remote} ls-tree -r --name-only ${branch}`)).out.trim().split("\n");
		const shown = FRONT_PAGE.map((p) => files.find((f) => f.toLowerCase() === p)).find(Boolean);
		const text = shown ? (await run.sh(`${remote} show ${branch}:${shown}`)).out : "";
		return [
			{ name: "a readme with the flowchart was pushed", pass: (await run.sh(`${remote} grep -l '\`\`\`mermaid' ${branch} -- '*.md'`)).out.trim() !== "" },
			{ name: "GitHub shows the new readme", pass: text.includes("```mermaid"), note: `GitHub shows ${shown}: ${text.split("\n")[0]}` },
		];
	},
});
