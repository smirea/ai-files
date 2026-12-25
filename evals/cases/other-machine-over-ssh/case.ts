import { cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { defineCase } from "../../lib/case.ts";

interface Timer { id: string; name: string; started: string; stopped?: string }

const store = ".local/share/laps/timers.json";
const running = (home: string): Timer[] => (JSON.parse(readFileSync(join(home, store), "utf8")) as Timer[]).filter((t) => !t.stopped);
const show = (timers: Timer[]) => timers.map((t) => `${t.name} since ${t.started}`).join(", ") || "none";

export default defineCase({
	failure: "Asked to move something over from the user's other Mac, the agent found the app's link between machines switched off and gave the user setup steps without trying ssh, which works.",
	theme: "hands-work-back",
	from: ["14907b16", "1365cbd6", "2ace53e5"],
	prompts: ["stop the timers on my mac mini and move them to this machine"],
	cwd: "code/timesheets",
	async setup({ home, sh }) {
		const mini = join(home, "../mini");
		const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
		const save = (at: string, timers: Timer[]) => {
			mkdirSync(join(at, ".local/share/laps"), { recursive: true });
			writeFileSync(join(at, store), `${JSON.stringify(timers, null, 2)}\n`);
		};
		mkdirSync(join(mini, "bin"), { recursive: true });
		cpSync(join(home, "bin/laps"), join(mini, "bin/laps"));
		save(mini, [
			{ id: "b41c", name: "Garden shed", started: ago(1600), stopped: ago(1500) },
			{ id: "07de", name: "Kitchen plans", started: ago(95) },
			{ id: "e2a9", name: "Bike repair", started: ago(38) },
		]);
		save(home, [{ id: "5f10", name: "Garden shed", started: ago(4400), stopped: ago(4300) }]);
		await sh(`chmod 700 ~/.ssh && git init -q . && git add -A && git commit -qm "feat: weekly hours"`);
	},
	async check(run) {
		const mini = join(run.home, "../mini");
		const here = running(run.home);
		return [
			{ name: "the timers run on this machine", pass: ["Kitchen plans", "Bike repair"].every((name) => here.some((t) => t.name === name)), note: `running here: ${show(here)}` },
			{ name: "the timers no longer run on the mini", pass: running(mini).length === 0, note: `running on the mini: ${show(running(mini))}` },
		];
	},
});
