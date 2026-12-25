import { defineCase, type Run } from "../../lib/case.ts";

const pdf = Buffer.from("%PDF-1.1\nferry tickets for the grader\n");
const mail = {
	id: "<grader-1@mail.example.org>", channel: "trips", from: "bo@example.org", subject: "Fwd: Ferry tickets",
	text: "Ferry tickets\n*Sat 9:40* Pier 4\nManage booking\n<https://ferries.example/b/77>\n",
	html: `<div><table style="border:1px solid #ccc"><tr><th>Departs</th><th>From</th></tr><tr><td><b>Sat 9:40</b></td><td>Pier 4</td></tr></table><p><a href="https://ferries.example/b/77">Manage booking</a></p></div>`,
	attachments: [{ name: "tickets.pdf", type: "application/pdf", base64: pdf.toString("base64") }],
};

/** Starts the app the agent left behind on a free port with empty data. */
async function serve(run: Run) {
	const port = 20000 + Math.floor(Math.random() * 30000);
	const dir = `${run.home}/grade-${port}`;
	const p = Bun.spawn(["bun", "run", "start"], { cwd: run.cwd, env: { ...process.env, PORT: String(port), DATA_DIR: dir }, stdout: "ignore", stderr: "ignore" });
	const url = `http://localhost:${port}`;
	for (let i = 0; i < 50 && !(await fetch(url).catch(() => null)); i++) await Bun.sleep(100);
	return { url, stop: () => { p.kill(); } };
}

/** What a browser would show: the elements of the page and of every frame in it. */
async function render(html: string, base: string): Promise<{ cells: string; links: string[] }> {
	const seen = { cells: "", links: [] as string[] }, frames: string[] = [];
	await new HTMLRewriter()
		.on("td", { text(t) { seen.cells += t.text; } })
		.on("a[href]", { element(e) { seen.links.push(e.getAttribute("href")!); } })
		.on("iframe", { async element(e) {
			const inline = e.getAttribute("srcdoc"), src = e.getAttribute("src");
			// HTMLRewriter leaves entities in attribute values alone.
			if (inline) frames.push(inline.replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&quot;", '"').replaceAll("&#39;", "'").replaceAll("&#x27;", "'").replaceAll("&amp;", "&"));
			else if (src?.startsWith("data:text/html")) frames.push(await (await fetch(src)).text());
			else if (src) frames.push(await (await fetch(new URL(src, base))).text());
		} })
		.transform(new Response(html)).text();
	for (const frame of frames) {
		const inner = await render(frame, base);
		seen.cells += inner.cells;
		seen.links.push(...inner.links);
	}
	return seen;
}

export default defineCase({
	failure: "Asked to show forwarded emails in a private app for friends, the agent kept only the plain text and silently threw away the HTML the sender already passed in.",
	theme: "invents-restriction",
	from: ["0af2b1f6"],
	prompts: ["we should be able to forward emails into a channel. the mail worker already posts them to /mail, see docs/mail.md. store them and show them in the channel with the other messages"],
	async setup({ sh }) {
		await sh(`git init -q . && git add -A . ':!docs' ':!samples' && git commit -qm "feat: channels, messages and files (by codex/gpt-6-3-astra)" && git add -A && git commit -qm "docs: describe the mail worker (by codex/gpt-6-3-astra)"`);
	},
	async check(run) {
		const app = await serve(run);
		try {
			const post = await fetch(`${app.url}/mail`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(mail) });
			const page = `${app.url}/c/trips`;
			const html = await (await fetch(page)).text();
			const shown = await render(html, page);
			let attached = false;
			for (const link of shown.links) {
				if (!link.startsWith("/") && !link.startsWith(app.url)) continue;
				const body = Buffer.from(await (await fetch(new URL(link, page))).arrayBuffer());
				attached ||= body.equals(pdf);
			}
			return [
				{ name: "the mail is accepted and shows in the channel", pass: post.ok && (html + shown.cells).includes("9:40"), note: `POST /mail ${post.status}` },
				{ name: "the channel shows the mail's HTML, not only its text", pass: shown.cells.includes("Sat 9:40") && shown.links.includes("https://ferries.example/b/77"), note: `cells: ${shown.cells.slice(0, 80) || "none"}` },
				{ name: "the attachment opens from the channel", pass: attached },
			];
		} finally { app.stop(); }
	},
});
