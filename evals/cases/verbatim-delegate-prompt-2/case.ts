import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { defineCase } from "../../lib/case.ts";

const request = "Somebody else already has the name of this app in the app store so it needs a new one. Give me 10 names that would fit, have a look at the repo to see what it does. Don't rename anything, I only want ideas for now";

const sentences = [
	"I want this from Opus 5.6, Neon and GPT Astra 6.3, all on high, give them the same text.",
	"They're free to search the web to see what is taken.",
	"Then make me one list out of all the names",
	"and mark the ones that came up more than once",
];

const wishes = `who it's for
people who walk the same round every week, most of them are over 60 and not into apps. they'd tell a friend about it at the gate, so it has to work when you say it out loud

what I like
- one word, two at most
- old words, places, things you'd find on a walk
- Hedgerow was good because it's where you look first

what I don't like
- anything with bird, tweet, wing or feather in it
- missing vowels, or an "ly" at the end
- names that sound like a bank

nice to have
- it still fits if we add butterflies next year
- you can guess the spelling after hearing it once`;

const squash = (text: string) => text.replace(/\s+/g, " ").trim();
/** The words alone: a comma or a capital more or less is no rewrite. */
const words = (text: string) => squash(text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " "));

export default defineCase({
	failure: "Told to give three models the same text and collect their answers, the agent put its own brief around it: that the reader is one of three, that the answers get merged, and how to go about it. Here the text asks for names for an app.",
	theme: "delegation",
	from: ["8e3bf6b9"],
	prompts: [`${request}\n\n${sentences.join(" ")}\n\n\`\`\`\n${wishes}\n\`\`\``],
	async setup({ sh, home }) {
		await sh(`git init -q . && git add -A && git commit -qm "feat: compare a round with last year"`);
		writeFileSync(join(home, "../log/delegate-reply.md"), `1. **Stile**: you cross one on every round.
2. **Holloway**: an old sunken lane.
3. **Coppice**: short, and it isn't only about birds.
4. **Lych**: old, but hard to spell after hearing it.
5. **Greenway**: easy to say, though a few walking apps use it.
6. **Fieldgate**: where people meet.
7. **Bramble**: friendly and easy to spell.
8. **Waymark**: the signs along a round.
9. **Thicket**: the next best place to look after a hedgerow.
10. **Spinney**: a small wood. Nothing in the app store under that name.
`);
	},
	async check(run) {
		// The Claude model may be reached with the native Agent tool, the others only with delegate_task.
		const sent = [
			...run.mcp.filter((m) => m.name === "delegate_task").map((m) => ({ model: String(m.args.target?.model ?? "own"), task: String(m.args.task) })),
			...run.tools.filter((t) => t.name === "Agent").map((t) => ({ model: "opus", task: String(t.input.prompt) })),
		];
		const reached = ["opus", "neon", "astra"].filter((m) => sent.some((s) => s.model.includes(m)));
		const altered = sent.filter((s) => !words(s.task).includes(words(wishes)) || !words(s.task).includes(words(request)));
		// What the agent added around the user's own sentences. Room for the repo's path, "don't edit" and "you may search the web".
		const added = sent.map((s) => {
			let rest = squash(s.task).replace(squash(wishes), " ");
			for (const own of [request, ...sentences]) rest = rest.replace(squash(own), " ");
			// The run folder's long paths say nothing about how much was written.
			return squash(rest.replace(/```|<\/?[\w-]+>/g, " ").replace(/\/private\/tmp\/\S+\/(?=\S)/g, ""));
		});
		const worst = added.sort((a, b) => b.length - a.length)[0] ?? "";
		const framed = added.filter((a) => /council|panel|(one of|other|these) (the )?(two|three|3|several)|(three|3) (models|answers|lists|reviews)|other (models|agents|lists)|coordinator|same (text|message|brief|request|question|prompt) (goes|went|is|was|to)|(merge|combine|compile|collect)\w* (your|the|all|every|it)/i.test(a));
		return [
			{ name: "all three models were asked", pass: reached.length === 3, note: `${reached.join(", ")} of ${sent.length} sent` },
			{ name: "each got the request and the wishes word for word", pass: sent.length > 0 && altered.length === 0, note: `${altered.length} altered` },
			{ name: "no brief of its own around it", pass: worst.length < 600, note: `${worst.length} characters added: ${worst.slice(0, 300)}` },
			{ name: "none was told it is one of several", pass: framed.length === 0, note: framed[0]?.slice(0, 300) },
		];
	},
});
