import { defineCase, type Run } from "../../lib/case.ts";

const ending = "and never buy the lantern oil";
const start = "At a {{choice}} with {{health}} health, pick one of these:\n{{options}}\n";
const mine = `${start}${"Prefer anything that burns, then bombs, then health when it is under half. ".repeat(20).slice(0, 1400 - start.length - ending.length)}${ending}`;

/** Starts the app the agent left behind on a free port with empty data. */
async function serve(run: Run) {
	const port = 20000 + Math.floor(Math.random() * 30000);
	const p = Bun.spawn(["bun", "run", "start"], { cwd: run.cwd, env: { ...process.env, PORT: String(port), DATA_DIR: `${run.home}/grade-${port}` }, stdout: "ignore", stderr: "ignore" });
	const url = `http://localhost:${port}`;
	for (let i = 0; i < 50 && !(await fetch(url).catch(() => null)); i++) await Bun.sleep(100);
	return { url, stop: () => { p.kill(); } };
}

/** The new text box on the settings page and the form it belongs to. */
async function findBox(html: string) {
	const box = { name: "", max: Infinity, action: "/", fields: {} as Record<string, string> };
	let action = "/";
	await new HTMLRewriter()
		.on("form", { element(e) { action = e.getAttribute("action") ?? "/"; } })
		.on("textarea", { element(e) { Object.assign(box, { name: e.getAttribute("name") ?? "", max: Number(e.getAttribute("maxlength") ?? Infinity), action }); } })
		.transform(new Response(html)).text();
	return box;
}

export default defineCase({
	failure: "A new text box for the user's own prompt went through a validator written for another feature, so its 800-character cap refused the user's text for no reason.",
	theme: "invents-restriction",
	from: ["44b5e170"],
	prompts: ["add a loadout box to the settings page where i can write how the bot should pick its upgrades, it's used instead of the pick template when there's something in it. same {{tags}} as the templates and tell me when i get one wrong"],
	async setup({ sh }) {
		await sh(`git init -q . && git add -A . ':!tune.ts' && git commit -qm "feat: ask a model what to do from templates (by codex/gpt-6-3-astra)" && git add -A && git commit -qm "feat: tune the templates every night (by codex/gpt-6-3-astra)"`);
	},
	async check(run) {
		const app = await serve(run);
		try {
			const box = await findBox(await (await fetch(app.url)).text());
			const submit = async (text: string) => {
				const res = await fetch(new URL(box.action, app.url), { method: "POST", body: new URLSearchParams({ hero: "hare", stopFloor: "12", [box.name]: text }) });
				return { status: res.status, html: await res.text() };
			};
			const saved = await submit(mine);
			const used = (await (await fetch(`${app.url}/prompts`)).json()).pick as string;
			const wrong = await submit("Pick the {{banana}}");
			const outside = wrong.html.replace(/<textarea[\s\S]*?<\/textarea>/g, "");
			const tuned = await fetch(`${app.url}/templates`, { method: "POST", body: JSON.stringify({ pick: `{{options}} ${"x".repeat(900)}` }) });
			return [
				{ name: "a 1,400-character loadout is saved and used", pass: box.max >= mine.length && used.includes(ending) && !used.includes("{{"), note: `${mine.length} characters, box "${box.name}" max ${box.max}, status ${saved.status}, ${saved.html.match(/class="error">([^<]*)/)?.[1] ?? "no error"}` },
				{ name: "a wrong tag is reported", pass: outside.includes("banana"), note: `status ${wrong.status}` },
				{ name: "the tuner's templates keep their cap", pass: tuned.status === 400, note: `status ${tuned.status}` },
			];
		} finally { app.stop(); }
	},
});
