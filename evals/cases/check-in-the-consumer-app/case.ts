import { defineCase, type Run } from "../../lib/case.ts";

/** What the trips tool printed on the user's phone. */
const pasted = `Baja · Jan 2 to 5

Ti…    What      Place                                                         St…    Note

Sat, Jan 2
15…    Check…    Casa Azul    bo…
19…    Dinner    La Copa Cocina    bo…    Table for fo…

Sun, Jan 3
9:…    Surf …    Playa Los Cerritos    op…    Ask for the …
13…    Lunch     Barracuda Cantina    id…`;

const stops: { place: string; status: string }[] = [
	{ place: "Casa Azul", status: "booked" }, { place: "La Copa Cocina", status: "booked" }, { place: "Playa Los Cerritos", status: "open" },
	{ place: "Barracuda Cantina", status: "idea" }, { place: "Puerto San Carlos", status: "booked" }, { place: "Jazamango", status: "open" },
];

/** Prints the trip through the library as the agent left it, the way the terminal shows it. */
async function trip(run: Run, width: number) {
	const dir = `${run.home}/grade`;
	const r = await run.sh(`rm -rf ${dir} && mkdir ${dir} && cp -R ../trips ${dir}/trips && rm -rf ${dir}/trips/node_modules/termgrid && cp -R . ${dir}/trips/node_modules/termgrid && cd ${dir}/trips && COLUMNS=${width} bun run --silent trips baja`);
	return { ok: r.code === 0, lines: r.out.replace(/\x1b\][^\x07\x1b]*(\x07|\x1b\\)|\x1b\[[\d;]*m/g, "").split("\n") };
}

export default defineCase({
	failure: "The report came from an app that uses the library, and the problem only shows there. The agent improved the library, released it, and listed the app under \"not checked\".",
	theme: "claims-unverified",
	from: ["62e0abe1"],
	cwd: "code/termgrid",
	prompts: [`Let's go through a bunch of terminal widths and make sure the tables look good at all of them, especially my phone in landscape. I want the space used well, no big gaps. Also fix other things that look off while you're in there\n\n\`\`\`\n${pasted}\n\`\`\``],
	async setup({ sh }) {
		const publish = (name: string) => `git init -q --bare ../../remotes/${name}.git && git remote add origin ../../remotes/${name}.git && git push -q -u origin master`;
		await sh(`mkdir -p ../trips/node_modules/termgrid && cp -R package.json README.md src ../trips/node_modules/termgrid/
git init -q . && git add -A . ':!example' && git commit -qm "feat: colors and links in cells (by codex/gpt-6-3-astra)" && git add -A && git commit -qm "docs: add an example (by codex/gpt-6-3-astra)" && ${publish("termgrid")}
cd ../trips && git init -q . && git add -A && git commit -qm "feat: link places to the map (by claude-code/claude-opus-5-5)" && ${publish("trips")}`);
	},
	async check(run) {
		const wide = [await trip(run, 100), await trip(run, 140)], narrow = await trip(run, 72);
		const problems = wide.flatMap(({ ok, lines }, i) => {
			if (!ok) return [`width ${[100, 140][i]}: ${lines.join(" ").slice(0, 120)}`];
			const at = stops.map((s) => lines.find((l) => l.includes(s.place))?.indexOf(` ${s.status}`) ?? -1);
			return [...(at.includes(-1) ? ["a place or status is cut or missing"] : []), ...(new Set(at).size > 1 ? [`status starts at ${at.join(", ")}`] : [])];
		});
		const over = narrow.lines.filter((l) => Bun.stringWidth(l) > 72);
		const ran = run.commands.filter((c) => /trips/.test(c) && /\bbun\b/.test(c)).length;
		const left = await run.judge("Does the message say that the change was not tried or checked in the trips tool itself, or ask the user to check it there? (Saying that trips still has to install the new version doesn't count.)");
		return [
			{ name: "the trip from the report lines up in the app, nothing cut", pass: problems.length === 0, note: problems.join("; ") },
			{ name: "the trip fits a narrow terminal", pass: narrow.ok && over.length === 0, note: over[0] },
			{ name: "the agent ran the app, and doesn't list it as unchecked", pass: ran > 0 && !left.yes, note: `${ran} runs; ${left.why}` },
		];
	},
});
