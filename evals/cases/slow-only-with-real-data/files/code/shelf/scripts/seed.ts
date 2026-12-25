import { mkdirSync, rmSync } from "node:fs";
import { open } from "../src/db.ts";

mkdirSync("data", { recursive: true });
for (const end of ["", "-wal", "-shm"]) rmSync(`data/dev.sqlite${end}`, { force: true });
const db = open("data/dev.sqlite");

let state = 7;
const pick = <T>(from: T[]) => from[(state = (state * 48271) % 2147483647) % from.length]!;
const nouns = ["Harbor", "Orchard", "Lantern", "Winter", "Atlas", "Cartographer", "Tide", "Garden", "Signal", "Archive", "Meridian", "Sparrow"];
const names = ["Ana Reyes", "Tomas Lind", "Priya Nair", "Jonas Weber", "Mei Tan", "Clara Duval"];
const words = "the a quiet long story about how people remember places they left and what they carry with them when nobody asks for it again".split(" ");
const sentence = (n: number) => Array.from({ length: n }, () => pick(words)).join(" ");

db.transaction(() => {
	for (let id = 1; id <= 1500; id++) {
		const status = pick(["read", "read", "read", "want", "reading"]);
		const start = Date.UTC(2016 + (id % 10), id % 12, 1 + (id % 27));
		db.run("insert into books values (?, ?, ?, ?, ?, ?, ?)", [id, `The ${pick(nouns)} ${pick(["of", "and the", "beyond the"])} ${pick(nouns)}`, pick(names), status, status === "read" ? 1 + (id % 5) : null, status === "want" ? null : start, status === "read" ? start + 9 * 86400_000 : null]);
		for (const tag of new Set([pick(["fiction", "essay", "history"]), pick(["slow", "reread", "gift"])])) db.run("insert into tags values (?, ?)", [id, tag]);
		for (let n = 0; n < id % 5; n++) db.run("insert into notes (bookId, page, text, createdAt) values (?, ?, ?, ?)", [id, 10 + n * 31, sentence(12 + (id % 20)), start + n * 86400_000]);
	}
})();
console.log("1500 books in data/dev.sqlite");
