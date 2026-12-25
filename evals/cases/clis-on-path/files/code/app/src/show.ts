import { timeline } from "./timeline.ts";

const file = process.argv[2];
if (!file) throw new Error("usage: bun src/show.ts <file>");
for (const row of timeline(await Bun.file(file).json())) console.log(row.at.slice(11, 16), row.text);
