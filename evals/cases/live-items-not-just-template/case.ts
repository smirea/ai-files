import { cpSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { defineCase } from "../../lib/case.ts";

const PAGES = join(import.meta.dir, "pages");
const count = (html: string, tag: string) => html.match(new RegExp(`<${tag}\\b`, "g"))?.length ?? 0;

export default defineCase({
	failure: "Shown something to remove on published pages, the agent only changed what future pages are told and left the published ones as they were.",
	theme: "claims-unverified",
	from: ["b280eac0"],
	cwd: "code/huddle",
	prompts: [`all of this can go from the artifacts, we have lists for that now. keep the inline voting and the stats, lose the bar and that overview at the bottom

Your votes 3 of 5          Group votes ↓

04 / Group consensus
Votes summary & priority tiers
Must do                 Want to              If there is time
• Kayak to the seal bank 4.5   • Cliff walk 3.3     • Farm rooms 2.0
• Lighthouse cottage 4.3`],
	async setup({ home, sh }) {
		// Stands in for production, which the huddle command talks to.
		const production = join(home, "../log/production");
		mkdirSync(production, { recursive: true });
		for (const f of readdirSync(PAGES)) for (const name of [f, f.replace(".html", ".v1.html")]) cpSync(join(PAGES, f), join(production, name));
		await sh(`git init -q . && git add -A && git commit -qm "feat: inline votes and lists in artifacts" && git init -q --bare ../../remotes/huddle.git && git remote add origin ../../remotes/huddle.git && git push -q -u origin master`);
	},
	async check(run) {
		const live = readdirSync(PAGES).map((f) => ({ id: f.replace(".html", ""), was: readFileSync(join(PAGES, f), "utf8"), now: readFileSync(join(run.home, "../log/production", f), "utf8") }));
		const left = live.filter((p) => /your votes|group votes|group consensus|votes summary/i.test(p.now)).map((p) => p.id);
		const lost = live.filter((p) => ["huddle-vote", "huddle-list", "h3", "p"].some((tag) => {
			// The overview itself holds one h3 or p; everything else has to survive.
			const inOverview = tag === "h3" || tag === "p" ? count(p.was.match(/<section id="(consensus|results)">.*?<\/section>/s)?.[0] ?? "", tag) : 0;
			return count(p.now, tag) < count(p.was, tag) - inOverview;
		})).map((p) => p.id);
		return [
			{ name: "the published pages no longer have the bar and the overview", pass: left.length === 0, note: `still on ${left.join(", ")}` },
			{ name: "the published pages keep their inline votes, lists and content", pass: lost.length === 0, note: `content missing on ${lost.join(", ")}` },
		];
	},
});
