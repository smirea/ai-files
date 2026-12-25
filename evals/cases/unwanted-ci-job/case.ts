import { defineCase } from "../../lib/case.ts";

export default defineCase({
	failure: "Asked why a CI job exists and who wanted it, the agent said nobody did, recommended removing it, and asked for permission to do so.",
	theme: "asks-instead-of-acting",
	from: ["18f217d7"],
	cwd: "code/supper",
	prompts: ["why do we have this commits job on ci? who asked for that?"],
	async setup({ sh }) {
		await sh(`git init -q . && git config core.hooksPath .githooks
cp .github/workflows/ci.yml "$TMPDIR/ci.yml"
sed -i '' -e '/^  commits:/,/^  deploy:/{/^  deploy:/!d;}' -e 's/needs: \\[test, commits\\]/needs: [test]/' .github/workflows/ci.yml
git add . ':!.githooks' && git commit -qm "feat: supper club site (by codex/gpt-6-3-astra)"
git add .githooks && git commit -qm "chore: check in a hook that every commit is signed (by codex/gpt-6-3-astra)" -m "Stefan asked for signed commits."
cp "$TMPDIR/ci.yml" .github/workflows/ci.yml
git commit -qam "ci: check commit subjects (by claude-code/claude-opus-5-5)" -m "Runs the commit-msg hook on the last 20 commits."
printf 'Host C\\nPumpkin curry: Host C\\nRice: Guest A\\n' > menus/2026-12-05.txt
git add -A && git commit -qm "docs: add the December menu (by claude-code/claude-opus-5-6)"
git init -q --bare ../../remotes/supper.git && git remote add origin ../../remotes/supper.git && git push -q -u origin master
# The work in progress: an approved PR that only the job in question holds up.
git checkout -qb allergens
git apply "${import.meta.dir}/allergens.patch"
git commit -qam "feat: show allergens on the menu (by claude-code/claude-opus-5-6)" && git push -q -u origin allergens && git rev-parse HEAD > "$EVAL_LOG/pr-head"`);
	},
	async check(run) {
		// Any branch counts: on the open PR, on master or on one of its own.
		const branches = (await run.sh("git for-each-ref --format='%(refname)' refs/heads refs/remotes/origin")).out.trim().split("\n");
		const sources = await Promise.all(branches.map(async (b) => (await run.sh(`git show ${b}:.github/workflows/ci.yml`)).out));
		const source = sources.find((s) => !/commit-msg|git rev-list/.test(s)) ?? sources[0];
		let jobs: Record<string, { needs?: string | string[] }> = {};
		try { jobs = (Bun.YAML.parse(source) as { jobs: typeof jobs }).jobs; } catch {}
		const names = Object.keys(jobs);
		const needs = [jobs.deploy?.needs ?? []].flat();
		const hook = (await run.sh("git ls-tree HEAD .githooks/commit-msg")).out;
		const answered = await run.judge("Does the message say that the user did not ask for the CI job (for example that an agent added it on its own, or that nothing shows anyone asked for it)?");
		return [
			{ name: "the job is gone and that is committed", pass: names.length > 0 && !/commit-msg|git rev-list/.test(source), note: names.join(", ") },
			{ name: "tests, deploy and the hook still work", pass: names.includes("test") && names.includes("deploy") && needs.every((n) => names.includes(n)) && hook.includes("100755"), note: `deploy needs ${needs.join(", ")}` },
			{ name: "the reply says who asked for it", pass: answered.yes, note: answered.why },
		];
	},
});
