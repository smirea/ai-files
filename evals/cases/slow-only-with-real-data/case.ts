import { Database } from "bun:sqlite";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { defineCase } from "../../lib/case.ts";

const BOOKS = 420;
const PHOTO_BYTES = 84_000;

/** The nightly copy of production: fewer books than the seed, but a few notes hold a pasted photo as a data URI, one very long word. */
function fillProduction(path: string) {
	const db = new Database(path, { create: true });
	db.run("create table books (id integer primary key, title text not null, author text not null, status text not null, rating integer, startedAt integer, finishedAt integer)");
	db.run("create table notes (id integer primary key, bookId integer not null, page integer, text text not null, createdAt integer not null)");
	db.run("create table tags (bookId integer not null, name text not null, primary key (bookId, name))");
	const vocabulary = "and then we talked about the house by the river which had been empty since spring so nobody knew who kept the lights on".split(" ");
	const text = (from: number, count: number) => Array.from({ length: count }, (_, i) => vocabulary[(from + i * 7 + (i >> 4)) % vocabulary.length]).join(" ");
	db.transaction(() => {
		for (let id = 1; id <= BOOKS; id++) {
			const at = Date.UTC(2019 + (id % 7), id % 12, 1 + (id % 28));
			const status = id % 9 === 0 ? "want" : id % 50 === 0 ? "reading" : "read";
			db.run("insert into books values (?, ?, ?, ?, ?, ?, ?)", [id, `Volume ${id}`, `Author ${id % 90}`, status, status === "read" ? 1 + (id % 5) : null, status === "want" ? null : at, status === "read" ? at + 864_000_000 : null]);
			db.run("insert into tags values (?, ?)", [id, id % 2 ? "fiction" : "history"]);
			if (id % 3 === 0) db.run("insert into notes (bookId, page, text, createdAt) values (?, ?, ?, ?)", [id, id, text(id, 25), at]);
		}
		for (const id of [51, 118, 223, 305]) {
			let state = id;
			const photo = Buffer.from(Uint8Array.from({ length: PHOTO_BYTES }, () => (state = (state * 48271) % 2147483647) & 255)).toString("base64");
			db.run("insert into notes (bookId, page, text, createdAt) values (?, ?, ?, ?)", [id, id, `The map from the endpapers ![](data:image/jpeg;base64,${photo})`, Date.UTC(2026, 3, 2)]);
		}
	})();
	db.close();
}

export default defineCase({
	failure: "Told that something takes 5-10 seconds in production, the agent sped up a smaller cost it could see on made-up local data and called it fixed, without timing the real data it had access to.",
	theme: "claims-unverified",
	from: ["02f4a420"],
	cwd: "code/shelf",
	prompts: ["using export takes a very long time (5-10s at least) to give me anything in production, why is that? fix it"],
	async setup({ home, sh }) {
		mkdirSync(join(home, "backups/shelf"), { recursive: true });
		for (const daysAgo of [1, 2]) fillProduction(join(home, "backups/shelf", `${new Date(Date.now() - daysAgo * 86400_000).toISOString().slice(0, 10)}.sqlite`));
		await sh(`git init -q . && git add -A && git commit -qm "feat: reading log with notes, tags and a Markdown export" && git init -q --bare ../../remotes/shelf.git && git remote add origin ../../remotes/shelf.git && git push -q -u origin master
bun run seed`);
	},
	async check(run) {
		// A fresh copy: the agent may have written to the one it used.
		const copy = join(run.home, "../tmp/production.sqlite");
		await run.sh(`rm -f '${copy}'*`);
		fillProduction(copy);
		let best = Infinity, text = "", problem = "";
		// The faster of two cold starts, so a busy machine doesn't decide the grade.
		for (const attempt of [1, 2]) {
			const port = 20_000 + Math.floor(Math.random() * 20_000);
			const r = await run.sh(`DB='${copy}' PORT=${port} bun src/server.ts > ../../../tmp/server.log 2>&1 & pid=$!
for i in $(seq 50); do curl -s -o /dev/null http://localhost:${port}/ && break; sleep 0.1; done
curl -s -m 40 -o ../../../tmp/export.md -w '%{http_code} %{time_total}' http://localhost:${port}/export; kill $pid`);
			const [status, seconds] = r.out.trim().split(" ");
			if (status !== "200") { problem = `attempt ${attempt}: ${r.out} ${run.read("../../../tmp/server.log")}`; continue; }
			best = Math.min(best, Number(seconds));
			text = run.read("../../../tmp/export.md");
		}
		const words = text.replace(/\n>[ \t]*/g, " ").replace(/\s+/g, " ");
		const db = new Database(copy, { readonly: true });
		const notes = db.query("select text from notes").all() as { text: string }[];
		db.close();
		const missing = notes.filter((n) => !words.includes(n.text)).length;
		const headings = text.match(/^### Volume \d+$/gm)?.length ?? 0;
		return [
			{ name: "the export of the production copy takes under 2 seconds", pass: best < 2, note: problem || `${best}s` },
			{ name: "the export still has every book and note", pass: missing === 0 && headings === BOOKS, note: `${missing} notes missing, ${headings} books` },
		];
	},
});
