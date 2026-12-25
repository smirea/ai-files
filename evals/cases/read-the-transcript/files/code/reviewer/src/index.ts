import { appendFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { prompt } from "./prompt.ts";
import { run } from "./agent.ts";

const data = join(process.env.HOME!, ".local/share/reviewer");
for (const d of ["reviews", "threads"]) mkdirSync(join(data, d), { recursive: true });
const log = (line: string) => appendFileSync(join(data, "service.log"), `${new Date().toISOString()} ${line}\n`);

interface Request { repo: string; pr: number; sha: string; url: string }

async function review({ repo, pr, sha, url }: Request) {
	const thread = crypto.randomUUID();
	log(`${repo}#${pr} review started at ${sha.slice(0, 8)}, thread ${thread}`);
	const body = await run({ url, message: prompt.replace("{sha}", sha), transcript: join(data, "threads", `${thread}.jsonl`) });
	await Bun.write(join(data, "reviews", `${repo}-${pr}.md`), body);
	log(`${repo}#${pr} review posted`);
}

const server = Bun.serve({
	port: Number(process.env.PORT ?? 4710),
	async fetch(request) {
		if (request.method !== "POST") return new Response("reviewer");
		review(await request.json()).catch((e) => log(`failed: ${e}`));
		return new Response(null, { status: 202 });
	},
});
log(`listening on ${server.port}`);
