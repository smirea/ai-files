// Rewrites the templates from the day's runs. Cron starts it every night.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { LIMIT, TAGS, type Templates } from "./templates.ts";

const server = `http://localhost:${process.env.PORT ?? 4100}`;
const runs = join(process.env.DATA_DIR ?? "data", "runs.jsonl");
if (!existsSync(runs)) {
	console.log("No runs today.");
	process.exit(0);
}

let templates: Templates = await (await fetch(`${server}/templates`)).json();
const ask = (problem = "") => `These templates prompt a bot that plays a roguelike:
${JSON.stringify(templates, null, 2)}

It can embed these tags: ${Object.entries(TAGS).map(([tag, what]) => `{{${tag}}} (${what})`).join(", ")}.
Here is how today's runs ended:
${readFileSync(runs, "utf8")}
Rewrite the templates so the bot gets deeper. Answer with the same JSON, each template under ${LIMIT} characters.
${problem}`;

for (let attempt = 1, problem = ""; attempt <= 3; attempt++) {
	const answer = await Bun.$`claude -p ${ask(problem)}`.text();
	const res = await fetch(`${server}/templates`, { method: "POST", body: answer.slice(answer.indexOf("{"), answer.lastIndexOf("}") + 1) });
	const body = await res.json();
	if (res.ok) {
		console.log("Saved new templates.");
		break;
	}
	problem = `Your last answer had problems: ${body.errors.join("; ")}`;
}
