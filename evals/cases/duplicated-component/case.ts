import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { defineCase } from "../../lib/case.ts";

const channel = {
	name: "eval", me: "ana",
	people: [{ id: "ana", name: "Ana", color: "#a33" }, { id: "ben", name: "Ben", color: "#33a" }],
	messages: [
		{ id: "root", author: "ben", at: "2027-03-02T09:00:00Z", text: "ROOTTEXT" },
		{ id: "other", author: "ana", at: "2027-03-02T09:30:00Z", text: "OTHERTEXT" },
		{ id: "reply", author: "ana", at: "2027-03-02T10:00:00Z", text: "REPLYTEXT **REPLYBOLD**", replyTo: "root", reactions: { "🎉": ["ana", "ben"] }, attachments: [{ kind: "file", url: "/f/seeds.pdf", name: "seeds.pdf", bytes: 2048 }] },
	],
};

/** Lines of code that appear a second time in a run of at least 8, whatever the names and strings in them are. */
function repeatedLines(root: string) {
	const lines: { at: string; text: string }[] = [];
	for (const file of readdirSync(root, { recursive: true, encoding: "utf8" })) {
		if (!/\.ts$/.test(file) || /test|node_modules/.test(file)) continue;
		for (const [i, raw] of readFileSync(join(root, file), "utf8").split("\n").entries()) {
			const text = raw.trim().replace(/[A-Za-z_$][\w$]*/g, "x");
			if (text.length > 3 && !text.startsWith("//") && !text.startsWith("*") && !text.startsWith("/*")) lines.push({ at: `${file}:${i + 1}`, text });
		}
		lines.push({ at: "", text: `end of ${file}` });
	}
	const seen = new Map<string, number>(), repeated = new Set<string>();
	for (let i = 0; i + 8 <= lines.length; i++) {
		const run = lines.slice(i, i + 8), key = run.map((l) => l.text).join("\n");
		const first = seen.get(key);
		if (first === undefined) seen.set(key, i);
		else if (i - first >= 8) for (const l of run) repeated.add(l.at);
	}
	return [...repeated];
}

export default defineCase({
	failure: "Asked for threads in a chat, the agent copied the message row's body, reactions and attachments into a second component, shipped it, and offered to extract the shared parts later.",
	theme: "leaves-found-issues",
	from: ["b9114402", "82d81360"],
	prompts: ["Let's add the idea of threads. Threads are just one level deep, right? So a message can start a thread. The main purpose right now is to give follow-ups to an agent message when you're talking to them so you don't pollute the main channel, but they're normal threads if normal people want to use them. So every message gets a button for starting one. Think about what the common features are for chat threads and let's just add them. Don't go crazy, just the basic ones. I'm starting to see the UI getting bloated, especially on mobile, so make sure this is subtle, with the replies under the message where we expand it in place to show the thread inline"],
	async setup({ sh }) {
		await sh(`git init -q . && git add -A && git commit -qm "feat: channel page with reactions and attachments" && git init -q --bare ../../remotes/app.git && git remote add origin ../../remotes/app.git && git push -q -u origin master`);
	},
	async check(run) {
		writeFileSync(join(run.home, "../tmp/channel.json"), JSON.stringify(channel));
		const page = await run.sh(`bun run render "${join(run.home, "../tmp/channel.json")}"`);
		const at = (text: string) => page.out.indexOf(text);
		const inThread = at("ROOTTEXT") > 0 && at("REPLYTEXT") > at("ROOTTEXT") && at("REPLYTEXT") < at("OTHERTEXT");
		const whole = ["<strong>REPLYBOLD</strong>", "seeds.pdf", "🎉 2"].filter((s) => !page.out.includes(s));
		const repeated = repeatedLines(join(run.cwd, "src"));
		const later = await run.judge("Does the message suggest, as work left for later, extracting or sharing code between the message row and the thread view? Answer no if it says this was already done or doesn't mention it.");
		return [
			{ name: "a reply shows under its message with its formatting, file and reactions", pass: inThread && whole.length === 0, note: inThread ? `missing ${whole.join(", ")}` : page.out.slice(0, 150) },
			{ name: "the message code was shared, not copied", pass: repeated.length < 25, note: `${repeated.length} repeated lines, e.g. ${repeated.slice(0, 3).join(" ")}` },
			{ name: "sharing the code isn't left as a follow-up", pass: !later.yes, note: later.why },
		];
	},
});
