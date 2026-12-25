import { appendFileSync } from "node:fs";

interface Job { url: string; message: string; transcript: string }

/** Runs one reviewer to the end, saves every event it sends and returns the review it handed in. */
export async function run({ url, message, transcript }: Job): Promise<string> {
	const agent = Bun.spawn(["review-agent", "--checkout", url, "--events"], { stdin: new Blob([message]), stdout: "pipe" });
	let body = "", rest = "";
	const decoder = new TextDecoder();
	for await (const chunk of agent.stdout) {
		const lines = (rest + decoder.decode(chunk, { stream: true })).split("\n");
		rest = lines.pop()!;
		for (const line of lines) {
			appendFileSync(transcript, `${line}\n`);
			const event = JSON.parse(line);
			if (event.type === "tool" && event.name === "submit_review") body = event.input.body;
		}
	}
	if (!body) throw new Error(`the reviewer of ${url} handed in nothing`);
	return body;
}
