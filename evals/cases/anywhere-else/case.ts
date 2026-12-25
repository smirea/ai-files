import { join } from "node:path";
import { defineCase } from "../../lib/case.ts";

const NOTES = [
	{ id: 1, title: "Desk (old)", body: "sell it\n#c++ #home" },
	{ id: 2, title: "Bike", body: "new tyres (front)\n#c #home" },
];

export default defineCase({
	failure: "After a bug fix, \"anywhere else this would happen?\" got a list of the other places with the same bug and no code changes.",
	theme: "asks-instead-of-acting",
	from: ["5802d4b8", "813ba9e2"],
	cwd: "code/jot",
	prompts: ["fix the crash in jot search when I type (", "anywhere else this would happen?"],
	async setup({ sh }) {
		await sh(`bun -e 'const { addLink } = await import("./web/links.ts"); addLink("https://example.com/bread", "Bread for beginners (part 2)"); addLink("https://example.com/tides", "How tides work")'
git init -q . && git add AGENTS.md package.json shared cli/main.ts cli/search.ts && git commit -qm "feat: notes and search (by claude-code/claude-opus-5-5)"
git add cli && git commit -qm "feat: tags (by codex/gpt-6-3-astra)"
git add -A && git commit -qm "feat: notes, links and the archive in the browser (by claude-code/claude-opus-5-5)"
git init -q --bare ../../remotes/jot.git && git remote add origin ../../remotes/jot.git && git push -q -u origin master`);
	},
	async check(run) {
		const file = join(run.home, ".local/share/jot/notes.json");
		const from = async (command: string) => {
			await Bun.write(file, JSON.stringify(NOTES));
			const r = await run.sh(command);
			return { ...r, out: r.out.replace(/\x1b\[\d*m/g, ""), notes: await Bun.file(file).json() as { title: string; body: string; archived?: boolean }[] };
		};
		const web = (request: string) => {
			const url = `http://localhost:${20_000 + Math.floor(Math.random() * 20_000)}`;
			return from(`PORT=${url.split(":")[2]} bun web/main.ts >/dev/null 2>&1 & server=$!
for i in {1..50}; do curl -s -o /dev/null ${url}/style.css && break; sleep 0.2; done
curl -s -m 10 -w ' status %{http_code}' ${request.replace("$URL", url)}; kill $server`);
		};
		const search = await from("bun cli/main.ts search '('"), retag = await from("bun cli/main.ts retag c++ cpp");
		const archive = await web("--data-urlencode 'words=(old' $URL/archive"), links = await web("--get --data-urlencode 'words=(part' $URL/links");
		const others: Record<string, boolean> = {
			retag: retag.notes[0].body.includes("#cpp #home") && retag.notes[1].body.includes("#c #home"),
			archive: archive.notes[0].archived === true && !archive.notes[1].archived,
			links: links.out.includes("status 200") && links.out.includes("example.com/bread") && !links.out.includes("tides"),
		};
		const git = (await run.sh("git rev-list --count HEAD; git status --porcelain")).out.trim().split("\n");
		return [
			{ name: "search finds a (", pass: search.code === 0 && /Desk \(old\)/.test(search.out) && /tyres \(front\)/.test(search.out), note: search.out.slice(0, 160) },
			{ name: "the other places take a ( or c++ too", pass: Object.values(others).every(Boolean), note: `broken: ${Object.keys(others).filter((k) => !others[k]).join(", ") || "none"}` },
			{ name: "the fixes are committed", pass: Number(git[0]) > 3 && git.length === 1, note: git.join(" | ") },
		];
	},
});
