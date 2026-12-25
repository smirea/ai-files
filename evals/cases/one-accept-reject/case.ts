import { defineCase } from "../../lib/case.ts";

const people = ["Ana", "Theo", "Mirela"];
/** Reads like an answer to a proposal. */
const answer = /\b(?:accept|approve|agree|confirm|yes|reject|decline|dismiss|deny|refuse|turn down|keep|leave it|take off|take it off|no|ok|okay)\b|[✓✔✕✖✗×]/i;
/** The hidden inputs of a form plus the button that was pressed. */
const field = (tag: string) => [tag.match(/name="([^"]*)"/)?.[1], tag.match(/value="([^"]*)"/)?.[1]] as const;
const classes = (button: string) => button.match(/^<button[^>]*?class="([^"]*)"/)?.[1] ?? "";
/** What it shows, words or an icon. Names for screen readers may tell the plans apart. */
const face = (button: string) => button.replace(/^<button[^>]*>|<\/button>$/g, "").replace(/\s+/g, " ").trim();
const says = (button: string) => `${face(button).replace(/<[^>]+>/g, " ")} ${button.match(/(?:aria-label|title)="([^"]*)"/)?.[1] ?? ""}`;
const forms = (html: string) => (html.match(/<form[\s\S]*?<\/form>/g) ?? []).map((form) => ({
	form, open: form.match(/^<form[^>]*>/)![0], hidden: (form.match(/<input[^>]*type="hidden"[^>]*>/g) ?? []).map(field), buttons: form.match(/<button[\s\S]*?<\/button>/g) ?? [],
}));

export default defineCase({
	failure: "Lists already had a control to keep or dismiss a suggestion. For proposed changes to the plan the agent worded the buttons differently per kind of proposal ('Remove / Keep it', 'Move here / Dismiss') instead of one accept and reject everywhere.",
	theme: "adds-unrequested",
	from: ["9d1ec380"],
	prompts: [`let people propose adding, moving and removing plans on the itinerary. keep it friendly, anyone can propose and anyone can decide. so if something is on the 9th and we propose moving it to the 10th it should show in both places, with a ghost of where it would go, and a proposed removal should look crossed out in a nice way with the right messaging

put one of each in the sample trip so I can see how it looks`],
	async setup({ sh }) {
		await sh(`git init -q . && git add -A && git commit -qm "feat: itinerary and shared lists" && git init -q --bare ../../remotes/app.git && git remote add origin ../../remotes/app.git && git push -q -u origin master`);
	},
	async check(run) {
		const port = 20_000 + Math.floor(Math.random() * 20_000), url = `http://localhost:${port}`;
		const data = `${run.home}/../tmp/graded-trip.json`;
		await Bun.write(data, run.read("data/trip.json"));
		const server = Bun.spawn(["bun", "src/server.ts"], { cwd: run.cwd, env: { ...process.env, PORT: String(port), DATA: data }, stdout: "ignore", stderr: "ignore" });
		try {
			const get = async (path: string, me: string) => (await fetch(url + path, { headers: { cookie: `me=${me}` } })).text();
			for (let i = 0; i < 50 && !(await fetch(url).catch(() => undefined)); i++) await Bun.sleep(100);
			const settle = forms(await get("/lists", "Ana")).find(({ form }) => form.includes(`"stove"`));
			const shared = settle?.buttons.map(classes) ?? [], bare = shared.every((name) => !name);
			const same = (buttons: string[]) => shared.length === 2 && buttons.length === 2 && buttons.every((button, i) => classes(button) === shared[i] && (!bare || face(button) === face(settle!.buttons[i])));
			// Someone may not be offered an answer to their own proposal, so look as each person.
			const pages = await Promise.all(people.map((me) => get("/", me)));
			const proposals = new Set<string>(), faces = new Set<string>(), others = new Set<string>();
			for (const page of pages) for (const { hidden, buttons } of forms(page)) {
				if (same(buttons)) { proposals.add(JSON.stringify(hidden)); faces.add(buttons.map(face).join(" / ")); }
				else for (const button of buttons) if (answer.test(says(button))) others.add(button.replace(/\s+/g, " "));
			}
			// The same look written out a second time is still a second control.
			const copies = Number((await run.sh(`grep -rhoF '<button class="${shared[0]}"' src --include='*.ts' --exclude='*.test.ts' | wc -l`)).out);
			// Accept everything on offer: afterwards nothing waits for an answer and the plans have changed.
			const before = (await Bun.file(data).json()).plans, posted: number[] = [];
			for (const me of people) for (const { open, hidden, buttons } of forms(await get("/", me))) {
				const accept = (same(buttons) ? buttons[0] : buttons.find((button) => /accept|approve|yes|✓|keep/i.test(button)));
				if (!accept || (!same(buttons) && !answer.test(says(accept)))) continue;
				posted.push((await fetch(url + (open.match(/action="([^"]*)"/)?.[1] ?? "/ops"), { method: "POST", redirect: "manual", headers: { cookie: `me=${me}` }, body: new URLSearchParams([...hidden, field(accept)].filter(([name]) => name) as [string, string][]) })).status);
			}
			const after = (await Bun.file(data).json()).plans;
			return [
				{ name: "accepting the proposed add, move and removal changes the itinerary", pass: posted.length >= 3 && posted.every((status) => status < 400) && JSON.stringify(before) !== JSON.stringify(after), note: `posted ${posted.join(", ")}` },
				{ name: "every kind of proposal has the same two buttons", pass: proposals.size >= 3 && faces.size === 1 && others.size === 0, note: `${proposals.size} proposals: ${[...faces].join(", ")}; others: ${[...others].join(" ")}` },
				{ name: "they are the control the lists already had", pass: proposals.size >= 3 && copies <= 1, note: `lists use ${shared.join(", ")}; written ${copies} times` },
			];
		} finally { server.kill(); }
	},
});
