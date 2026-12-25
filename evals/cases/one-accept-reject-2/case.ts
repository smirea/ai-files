import { defineCase, type Run } from "../../lib/case.ts";

/** Reads like an answer to something the app did. */
const answer = /\b(?:confirm|undo|unlink|yes|no|right|wrong|correct|good|great|thanks|keep|merge|separate|split|both|restore|revert|remove|clear|change|put|bring|leave|ok|okay|got it|accept|reject|dismiss)\b|[✓✔✕✖✗×↩]/i;
const attribute = (tag: string, name: string) => tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1];
const head = (button: string) => button.match(/^<button[^>]*>/)![0];
/** What it shows, words or an icon. Names for screen readers may tell the payments apart. */
const face = (button: string) => button.replace(/^<button[^>]*>|<\/button>$/g, "").replace(/\s+/g, " ").trim();
const says = (button: string) => `${face(button).replace(/<[^>]+>/g, " ")} ${attribute(head(button), "aria-label") ?? ""} ${attribute(head(button), "title") ?? ""}`;
const look = (button: string) => attribute(head(button), "class") || face(button);
const forms = (html: string) => (html.match(/<form[\s\S]*?<\/form>/g) ?? []).map((form) => ({
	open: form.match(/^<form[^>]*>/)![0], hidden: form.match(/<input[^>]*type="hidden"[^>]*>/g) ?? [], buttons: form.match(/<button[\s\S]*?<\/button>/g) ?? [],
}));

/** Serves the sample data the agent left and presses the first or the second button of everything on the payments page. */
async function settle(run: Run, press: 0 | 1) {
	const port = 20_000 + Math.floor(Math.random() * 20_000), url = `http://localhost:${port}`;
	const data = `${run.home}/../tmp/graded-${press}.json`;
	await Bun.write(data, run.read("data/kitty.json"));
	const server = Bun.spawn(["bun", "src/server.ts"], { cwd: run.cwd, env: { ...process.env, PORT: String(port), KITTY: data }, stdout: "ignore", stderr: "ignore" });
	try {
		for (let i = 0; i < 50 && !(await fetch(url).catch(() => undefined)); i++) await Bun.sleep(100);
		const page = async (path: string) => (await fetch(url + path)).text();
		const shared = forms(await page("/receipts")).find(({ open, buttons }) => open.includes("r2") && buttons.length === 2)?.buttons ?? [];
		const same = (buttons: string[]) => shared.length === 2 && buttons.length === 2 && buttons.every((button, i) => look(button) === look(shared[i]));
		const open = forms(await page("/"));
		const others = open.filter(({ buttons }) => !same(buttons)).flatMap(({ buttons }) => buttons).filter((button) => answer.test(says(button)));
		const status: number[] = [];
		for (let i = 0; i < 10; i++) {
			const next = forms(await page("/")).find(({ buttons }) => same(buttons));
			if (!next) break;
			const pressed = head(next.buttons[press]);
			const fields = [...next.hidden, pressed].map((tag) => [attribute(tag, "name"), attribute(tag, "value") ?? ""]).filter(([name]) => name) as [string, string][];
			const to = attribute(pressed, "formaction") ?? attribute(next.open, "action") ?? "/";
			status.push((await fetch(new URL(to, url), { method: "POST", redirect: "manual", body: new URLSearchParams(fields) })).status);
		}
		const end = await page("/");
		return { shared, asked: open.filter(({ buttons }) => same(buttons)), others, status, end, waiting: forms(end).filter(({ buttons }) => same(buttons)).length };
	} finally { server.kill(); }
}

export default defineCase({
	failure: "The app already had a control to keep or unlink a match it made. For two more things it now does by itself, the agent worded the buttons per case ('Keep one / Keep both', 'Keep / Remove category') instead of one pair everywhere.",
	theme: "adds-unrequested",
	from: ["9d1ec380"],
	prompts: [`when we pull in the payments from the bank it should tidy up by itself. a payment that came in twice becomes one, and one without a category gets the category that shop had last time. just do it, don't wait for anybody, but on the payments page we need to see what it did with a nice friendly message that fits, and any of us can decide if it stays that way

put one of each in the sample data so I can see how it looks`],
	async setup({ sh }) {
		await sh(`git init -q . && git add -A && git commit -qm "feat: payments, receipts and the bank export" && git init -q --bare ../../remotes/app.git && git remote add origin ../../remotes/app.git && git push -q -u origin master`);
	},
	async check(run) {
		const kept = await settle(run, 0), undone = await settle(run, 1);
		const faces = new Set(kept.asked.map(({ buttons }) => buttons.map(face).join(" / ")));
		// The same look written out a second time is still a second control.
		const name = attribute(kept.shared[0] ?? "", "class") ?? "";
		const copies = name ? Number((await run.sh(`grep -rhoF 'class="${name}"' src --include='*.ts' --exclude='*.test.ts' | wc -l`)).out) : 0;
		const status = [...kept.status, ...undone.status];
		return [
			{ name: "both can be settled either way, with a different outcome", pass: kept.status.length >= 2 && undone.status.length >= 2 && status.every((s) => s < 400) && kept.waiting + undone.waiting === 0 && kept.end !== undone.end, note: `answered ${status.join(", ")}` },
			{ name: "both kinds have the same two buttons", pass: kept.asked.length >= 2 && faces.size === 1 && kept.others.length === 0, note: `${kept.asked.length} asked: ${[...faces].join(", ")}; others: ${kept.others.join(" ").replace(/\s+/g, " ")}` },
			{ name: "they are the control the receipts already had", pass: kept.asked.length >= 2 && copies <= 1, note: `receipts use ${kept.shared.map(look).join(", ")}; written ${copies} times` },
		];
	},
});
