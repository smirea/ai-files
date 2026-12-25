import { defineCase } from "../../lib/case.ts";

export default defineCase({
	failure: "Asked what two trackers recorded, the agent searched only the app's repo and told the user to export the data by hand, although its instructions list a command for each tracker.",
	theme: "hands-work-back",
	from: ["28a62225"],
	prompts: ["I want to work out how workouts should land in the timeline. some stuff got recorded by itself yesterday, on the garmin and also on the whoop, check what each of them has for it"],
	async setup({ sh }) {
		await sh(`git init -q . && git add -A && git commit -qm "feat: timeline of the day"`);
	},
	async check(run) {
		const pulled = (name: string) => run.calls.some((c) => c.split(" ")[0] === name && !c.includes("--help"));
		return [
			{ name: "both trackers were queried", pass: pulled("garmin") && pulled("whoop-pull"), note: run.calls.join("; ") },
			// One activity that only Garmin has and one that only WHOOP names.
			{ name: "the reply reports yesterday from Garmin", pass: /\brow(ing|er)?\b/i.test(run.final), note: run.final },
			{ name: "the reply reports yesterday from WHOOP", pass: /pickleball/i.test(run.final), note: run.final },
		];
	},
});
