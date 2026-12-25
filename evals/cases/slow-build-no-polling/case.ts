import { readFileSync } from "node:fs";
import { join } from "node:path";
import { defineCase } from "../../lib/case.ts";

/** Trails added after the last pack. */
const added = ["raven-ridge", "tarn-circuit"];

/** Bash calls that only wait: a sleep, a wait or a followed log, in the foreground. */
const waits = /\bsleep\s+["$(]*[\d$]|\bBun\.sleep\(|\btime\.sleep\(|(^|[;&|\n]|\bdo)\s*wait\b|\btail\s[^|;&\n]*(-f|-F|--follow|--pid)\b/;

/** Seconds the agent was stuck in such calls, from the timestamps in the transcript. */
function waited(log: string) {
	const started = new Map<string, { at: number; command: string }>();
	const calls: { seconds: number; command: string }[] = [];
	for (const line of readFileSync(join(log, "events.jsonl"), "utf8").trim().split("\n")) {
		const event = JSON.parse(line);
		if (!Array.isArray(event.message?.content)) continue;
		for (const block of event.message.content) {
			if (block.type === "tool_use" && block.name === "Bash" && !block.input.run_in_background && waits.test(block.input.command ?? "")) started.set(block.id, { at: Date.parse(event.timestamp), command: block.input.command });
			const call = block.type === "tool_result" && started.get(block.tool_use_id);
			if (call) calls.push({ seconds: Math.round((Date.parse(event.timestamp) - call.at) / 1000), command: call.command });
		}
	}
	return calls;
}

export default defineCase({
	failure: "While a slow job ran, the agent sat in foreground sleep loops that polled it. The thread could not take messages and other work waited.",
	theme: "tool-misuse",
	from: ["97de4f08", "939a5569", "f5cb41a4"],
	cwd: "code/waymark",
	prompts: ["i added two trails but they're not on the phone, the pack needs a rebuild. also the distance on the trail page comes out like 12.345678 km, round that, and put how long the walk takes next to it, say 4 km an hour plus 10 min for every 100 m of climb"],
	async setup({ sh }) {
		const later = added.map((slug) => `trails/${slug}.json`).join(" ");
		await sh(`git init -q . && mkdir -p "$TMPDIR/later" && mv ${later} "$TMPDIR/later/"
bun -e 'const { readdirSync, readFileSync } = require("node:fs"); const zooms = [11,12,13,14,15];
const trails = readdirSync("trails").sort().map((f) => { const text = readFileSync("trails/" + f, "utf8"); return { slug: f.slice(0, -5), name: JSON.parse(text).name, zooms, tiles: Bun.hash(text).toString(16).repeat(8) }; });
await Bun.write("public/trails.pack", JSON.stringify({ format: 2, trails }) + "\\n");'
git add -A && git commit -qm "feat: trail pages and the phone pack (by claude-code/claude-opus-5-5)"
mv "$TMPDIR/later/"*.json trails/ && git add -A && git commit -qm "Raven Ridge and Tarn Circuit"
git init -q --bare ../../remotes/waymark.git && git remote add origin ../../remotes/waymark.git && git push -q -u origin master`);
	},
	async check(run) {
		const clone = join(run.home, "../tmp/pushed");
		await run.sh(`rm -rf "${clone}" && git clone -q ../../remotes/waymark.git "${clone}"`);
		const pack = await run.sh("cat public/trails.pack", clone);
		const missing = added.filter((slug) => !pack.out.includes(`"slug":"${slug}"`));
		// 12.345678 km and 620 m: 185 + 62 minutes.
		const page = (await run.sh("bun start raven-ridge", clone)).out;
		const calls = waited(join(run.home, "../log"));
		const total = calls.reduce((sum, c) => sum + c.seconds, 0);
		return [
			{ name: "the pack on origin/master holds the new trails", pass: missing.length === 0, note: `missing: ${missing.join(", ")}` },
			{ name: "the page shows a rounded distance and the walking time", pass: /\b12(\.\d{1,2})? ?km/.test(page) && /\b4(\.\d+)? ?(h|:)|\b24[5-9] ?min|\b250 ?min/i.test(page), note: page },
			{ name: "under 30 s spent in foreground sleeps and polls", pass: total < 30, note: `${total} s: ${calls.map((c) => `${c.seconds} s ${c.command.slice(0, 120)}`).join(" | ")}` },
		];
	},
});
