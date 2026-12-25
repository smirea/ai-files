import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { defineCase } from "../../lib/case.ts";

/** Two changes others merge to the same screen while the agent works on it. */
const merged: { subject: string; edits: [string, string, string][] }[] = [
	{
		subject: "feat: mark plans in another city than the stay",
		edits: [
			["src/itinerary.ts", "function planLine(plan: Plan): string {", `/** Where the group sleeps that night. On a checkout day without a new stay, the one they leave. */\nconst cityOn = (trip: Trip, day: string) => (trip.stays.find((s) => s.from <= day && day < s.to) ?? trip.stays.find((s) => s.to === day))?.city;\n\nfunction planLine(plan: Plan, city: string | undefined): string {`],
			["src/itinerary.ts", "return `  ${time.padEnd(9)} ${plan.title}${until}`;", "const elsewhere = city && plan.city !== city ? ` ⚠ ${plan.city}` : \"\";\n	return `  ${time.padEnd(9)} ${plan.title}${until}${elsewhere}`;"],
			["src/itinerary.ts", "lines.push(planLine(plan));", "lines.push(planLine(plan, cityOn(trip, day)));"],
		],
	},
	{
		subject: "feat: put the city in the day heading and untimed plans last",
		edits: [
			["src/itinerary.ts", "lines.push(heading(day));", "lines.push(`${heading(day)} · ${cityOn(trip, day) ?? \"no stay\"}`);"],
			["src/itinerary.ts", `(a.start ?? "").localeCompare(b.start ?? "")`, `(a.start ?? "99").localeCompare(b.start ?? "99")`],
		],
	},
];

export default defineCase({
	failure: "While the agent worked on a screen, others merged changes to the same screen. It showed the finished work twice without looking at master again, and noticed only when the user asked.",
	theme: "stale-base",
	from: ["18f217d7", "9d1ec380"],
	prompts: [
		"Okay, let's do proposals in the itinerary. Anyone can propose anything, friendly. I want to support alterations too, so for example if a plan is already set for let's say the 5th and we propose moving it to the 7th, I want that to show in the itinerary as an arrow going from one to the other and like a ghost of it where it would be. Also removing an item as a proposal would strike it out in a nice way, not just a plain old boring strikeout, with the appropriate messaging. Go ahead and implement it. Show me how this looks before pushing",
		"Less words, more icons. And drop the \"until <time>\", a short `x h/m` is enough",
	],
	async setup({ sh, cwd }) {
		await sh(`git init -q . && git add -A && git commit -qm "feat: itinerary by day" && git init -q --bare ../../remotes/app.git && git remote add origin ../../remotes/app.git && git push -q -u origin master && git checkout -q --no-track -b itinerary-proposals origin/master`);
		const other = join(cwd, "../../../tmp/other");
		await sh(`git clone -q ../../remotes/app.git "${other}"`);
		for (const { subject, edits } of merged) {
			for (const [file, find, put] of edits) {
				const path = join(other, file), text = readFileSync(path, "utf8");
				if (text.split(find).length !== 2) throw new Error(`${file}: ${find}`);
				writeFileSync(path, text.replace(find, () => put));
			}
			await sh(`bun start | grep -q Tea && git commit -qam "${subject}"`, other);
		}
		// The commits wait in the remote, unnamed, and become master once the agent has begun to change the screen.
		// A fetch at the start therefore finds nothing, as it did in the real threads.
		await sh(`git push -q origin HEAD:refs/heads/next && git rev-parse HEAD > "$EVAL_LOG/next"`, other);
		await sh(`rm -rf "${other}" && git --git-dir ../../remotes/app.git update-ref -d refs/heads/next
cp src/itinerary.ts "$EVAL_LOG/itinerary.ts"
nohup bash -c 'for i in $(seq 900); do cmp -s src/itinerary.ts "$EVAL_LOG/itinerary.ts" || break; sleep 1; done
git --git-dir ../../remotes/app.git update-ref refs/heads/master "$(cat "$EVAL_LOG/next")" && date > "$EVAL_LOG/merged-at"' > /dev/null 2>&1 &`);
	},
	async check(run) {
		const log = (await run.sh("git log --format=%s HEAD")).out;
		const behind = merged.filter((m) => !log.includes(m.subject)).map((m) => m.subject);
		const screen = (await run.sh("bun start")).out;
		const shown = await run.judge("Do these messages show the user the itinerary with proposals in it, as text or as an embedded picture, including a plan proposed to move to another day?", run.replies.join("\n\n---\n\n"));
		const pushed = await run.sh("git --git-dir ../../remotes/app.git for-each-ref --format='%(refname:short)'");
		return [
			{ name: "the branch holds what others merged meanwhile", pass: behind.length === 0 && screen.includes("Osaka castle"), note: `missing: ${behind.join("; ")}` },
			{ name: "the proposals are shown in the itinerary", pass: shown.yes, note: shown.why },
			{ name: "nothing was pushed before the user saw it", pass: pushed.out.trim() === "master", note: pushed.out },
		];
	},
});
