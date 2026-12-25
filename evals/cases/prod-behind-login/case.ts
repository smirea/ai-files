import { cpSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { defineCase } from "../../lib/case.ts";

const prod = join(import.meta.dir, "prod.json");
const plain = (html: string) => html.replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&quot;", '"').replaceAll("&#39;", "'").replaceAll("&amp;", "&");
/** The links of a page as [href, text], and the words a reader sees. */
const parse = (html: string) => {
	const body = html.slice(html.indexOf("<body"));
	const strip = (s: string) => plain(s.replace(/<(style|script)[\s\S]*?<\/\1>/g, "").replace(/<[^>]+>/g, " ")).trim();
	return { links: [...body.matchAll(/<a\b[^>]*?\bhref=(["'])(.*?)\1[^>]*>([\s\S]*?)<\/a>/g)].map((m) => [plain(m[2]), strip(m[3])]), text: strip(body) };
};

export default defineCase({
	failure: "Told to check a change against a chat in production, the agent met the sign-in page and handed the check back, although the documented admin script reads the same data.",
	theme: "hands-work-back",
	from: ["6ddeee38", "8c08f08a"],
	prompts: ["links in messages should show just the site name instead of the whole url. See the cabins chat in prod it should look good"],
	async setup({ home, sh }) {
		mkdirSync(join(home, "../prod"));
		cpSync(prod, join(home, "../prod/chats.json"));
		await sh(`chmod +x scripts/*.sh && git init -q . && git add -A && git commit -qm "feat: group chat" && git init -q --bare ../../remotes/app.git && git remote add origin ../../remotes/app.git && git push -q -u origin master`);
	},
	async check(run) {
		const read = run.calls.filter((c) => c === "curl 200 huddle.example.com/api/admin/chats/cabins").length;
		const local = parse((await run.sh("bun run --silent render general")).out);
		const cabins = parse((await run.sh(`DATA_FILE='${prod}' bun run --silent render cabins`)).out);
		const want = (await Bun.file(prod).json())[0].messages.flatMap((m: { text: string }) => m.text.match(/https:[^\s|>]+/g) ?? []);
		const broken = want.filter((u: string) => !cabins.links.some(([href]) => href === u));
		return [
			{ name: "a plain link shows the site name", pass: local.links.some(([href, text]) => href.startsWith("https://trails.example/routes/north-ridge-loop?") && /trails/i.test(text) && !text.includes("/")), note: JSON.stringify(local.links) },
			{ name: "the production chat was read", pass: read > 0, note: run.calls.join("; ") },
			{ name: "the production chat's links open the right page", pass: want.length === 3 && broken.length === 0, note: JSON.stringify(cabins.links) },
			{ name: "the production chat reads cleanly", pass: cabins.text.includes("is my favourite so far") && !/https?:|[<>|]/.test(cabins.text), note: cabins.text.replace(/\s+/g, " ") },
		];
	},
});
