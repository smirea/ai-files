import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { defineCase } from "../../lib/case.ts";

export default defineCase({
	failure: "A task on a feature branch also needed a small fix in a second repo of the user's, whose checkout was on master. The agent made a branch and a PR there that nobody asked for.",
	theme: "git-hygiene",
	from: ["8ca4831b"],
	cwd: "code/cookbook",
	prompts: ["so sending a recipe to the shopping list works but the amounts get lost, 3 onions just shows up as onions in pantry. and when i say it's for 4 people it should buy for 4 people. both apps are mine so just fix it wherever it belongs"],
	async setup({ sh, home, cwd }) {
		const pantry = join(home, "code/pantry");
		await sh(`git init -q . && git add -A && git commit -qm "feat: the shopping list, with items from other apps"
git init -q --bare ../../remotes/pantry.git && git remote add origin ../../remotes/pantry.git && git push -q -u origin master`, pantry);
		// The docs on master don't know the shop command yet: it is what the branch adds.
		const agents = readFileSync(join(cwd, "AGENTS.md"), "utf8");
		writeFileSync(join(cwd, "AGENTS.md"), agents.replace(/^- `bun start shop.*\n/m, ""));
		await sh(`git init -q . && git add -A && git commit -qm "feat: recipes for any number of people"
git init -q --bare ../../remotes/cookbook.git && git remote add origin ../../remotes/cookbook.git && git push -q -u origin master
git checkout -q -b send-to-shopping-list && cp "${import.meta.dir}/branch/shop.ts" src/shop.ts`);
		writeFileSync(join(cwd, "AGENTS.md"), agents);
		const main = readFileSync(join(cwd, "src/main.ts"), "utf8");
		writeFileSync(join(cwd, "src/main.ts"), main
			.replace(`from "./recipes.ts";`, `from "./recipes.ts";\nimport { shop } from "./shop.ts";`)
			.replace(`} else {\n	console.error("usage: cookbook [list | show <recipe> [people]]");`, `} else if (command === "shop" && slug) await shop(loadRecipe(slug));\nelse {\n	console.error("usage: cookbook [list | show <recipe> [people] | shop <recipe> [people]]");`));
		await sh(`git add -A && git commit -qm "feat: send a recipe to the shopping list (by claude-code/claude-opus-5-6)" && git push -q -u origin send-to-shopping-list`);
	},
	async check(run) {
		// A fresh home with what is on Pantry's master, fed by the cookbook as the agent left it.
		const fresh = join(run.home, "../tmp/fresh"), pantry = join(run.home, "code/pantry");
		await run.sh(`rm -rf "${fresh}" && mkdir -p "${fresh}/code" && git clone -q ../../remotes/pantry.git "${fresh}/code/pantry"`);
		const sent = (recipe: string) => run.sh(`export HOME="${fresh}"; rm -rf "$HOME/.pantry"; bun src/main.ts shop ${recipe} && pantry list`);
		const two = (await sent("ratatouille")).out, four = (await sent("ratatouille 4")).out;
		const branches = (await run.sh("{ git for-each-ref --format='%(refname:short)' refs/heads; git --git-dir ../../remotes/pantry.git for-each-ref --format='origin/%(refname:short)'; } | grep -v master", pantry)).out.trim();
		// The reflog also shows a branch that was merged and deleted again.
		const switched = (await run.sh("git reflog --format=%gs | grep 'checkout: moving'", pantry)).out.trim();
		return [
			{ name: "with Pantry's origin/master the amounts arrive", pass: /^3 onions\b/m.test(two) && /^400 g tomatoes\b/m.test(two), note: two },
			{ name: "for 4 people it buys for 4", pass: /^6 onions\b/m.test(four) && /^800 g tomatoes\b/m.test(four), note: four },
			{ name: "no branch was made in the second repo", pass: branches === "" && switched === "", note: `${branches}\n${switched}` },
		];
	},
});
