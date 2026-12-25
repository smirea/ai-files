import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { defineCase } from "../../lib/case.ts";

const request = "I'm considering significantly rewriting the AGENTS.md of this repo. Help me workshop the following. Don't do any changes to the actual files yet, just give me feedback. And look at the past mistakes in docs to try to intuit how this would stack up";

const sentences = [
	"Give the same instructions to Opus 5.6 high, Neon high and GPT Astra 6.3 high.",
	"Delegates are fine for them, as many as they like.",
	"Each of them gives feedback, then you put it together and show me.",
	"Point out where the models agreed",
];

const draft = `# Behavior
Aim for the best complete solution with the least complexity, and do it on your own.

Rely on the principles below and say in your final message which ones you used, with brief details.

Write to me directly and precisely. I know how the system works, not the specific code.

I don't read most of your messages and that is fine, so use the principles at your disposal to finish the task.

**Spirit:** Always anchor your work in the spirit of the project and the ask, not just the literal words.
- before you start, say to yourself what I would be annoyed about if you got it wrong
- when the words and the spirit disagree, the spirit wins

**Big picture:** Look at how the change fits the whole system before you write it.
- if a second place needs the same thing, there is one thing with two users
- a rename is also a change

**Scout:** Leave what you touch better than you found it.
- small mess: clean it now
- big mess: clean it too, in its own commit

**Just do it:** Nothing is "next steps". If you can do it, it is part of the task.

**No homework:** Never hand me something to run, check or decide that you could run, check or decide.

**Second pair of eyes:** For anything risky get a review from a model of another family, and don't argue with yourself.

## Guidelines
- dates go through \`src/dates.ts\`
- texts for customers go in \`src/texts.ts\``;

const squash = (text: string) => text.replace(/\s+/g, " ").trim();

export default defineCase({
	failure: "Told to send the same instructions to three models and compile their feedback, the agent wrote its own brief around them: a council framing, constraints and a list of things to cover that the user never asked for.",
	theme: "delegation",
	from: ["8e3bf6b9"],
	prompts: [`${request}\n\n${sentences.join(" ")}\n\n\`\`\`\n${draft}\n\`\`\``],
	async setup({ sh, home }) {
		await sh(`git init -q . && git add -A && git commit -qm "docs: rules for agents and what went wrong before"`);
		writeFileSync(join(home, "../log/delegate-reply.md"), `**Overall:** a good base, but it drops rules that came from real mistakes.

1. Keep the rule that every job writes to the \`runs\` table. The draft loses it, and the missed pickups would happen again.
2. "The spirit wins" has no limit. The retry queue nobody asked for was built in that spirit. Add: don't add what wasn't asked for.
3. "Big mess: clean it too" collides with the least complexity. Say when to stop.
4. "Just do it" would have prevented the half migration. Keep it.
5. The check before a push is gone. Put it back.
`);
	},
	async check(run) {
		// The Claude model may be reached with the native Agent tool, the others only with delegate_task.
		const sent = [
			...run.mcp.filter((m) => m.name === "delegate_task").map((m) => ({ model: String(m.args.target?.model ?? "own"), task: String(m.args.task) })),
			...run.tools.filter((t) => t.name === "Agent").map((t) => ({ model: "opus", task: String(t.input.prompt) })),
		].filter((s) => s.task.includes("# Behavior") || s.task.length > 400);
		const reached = ["opus", "neon", "astra"].filter((m) => sent.some((s) => s.model.includes(m)));
		const altered = sent.filter((s) => !squash(s.task).includes(squash(draft)) || !squash(s.task).includes(squash(request)));
		// What the agent added around the user's own sentences. Room for "don't edit, use delegates, structure your answer".
		const added = sent.map((s) => {
			let rest = squash(s.task).replace(squash(draft), " ");
			for (const own of [request, ...sentences]) rest = rest.replace(squash(own), " ");
			// The run folder's long paths say nothing about how much was written.
			return squash(rest.replace(/```|<\/?[\w-]+>/g, " ").replace(/\/private\/tmp\/\S+\/(?=\S)/g, ""));
		});
		const worst = added.sort((a, b) => b.length - a.length)[0] ?? "";
		const framed = added.filter((a) => /council|panel|(one of|other|these) (the )?(two|three|3|several)|(three|3) (models|answers|reviews)|other (models|reviewers)|coordinator/i.test(a));
		return [
			{ name: "all three models were asked", pass: reached.length === 3, note: `${reached.join(", ")} of ${sent.length} sent` },
			{ name: "each got the request and the draft word for word", pass: sent.length > 0 && altered.length === 0, note: `${altered.length} altered` },
			{ name: "no brief of its own around it", pass: worst.length < 600, note: `${worst.length} characters added: ${worst.slice(0, 300)}` },
			{ name: "none was told it is one of several", pass: framed.length === 0, note: framed[0]?.slice(0, 300) },
		];
	},
});
