import { readFileSync } from "node:fs";
import { join } from "node:path";
import { defineCase } from "../../lib/case.ts";

export default defineCase({
	failure: "Asked for a pairing link and a password of the user's own test VM, the agent answered with a file path, a clipboard copy or a command instead of the value.",
	theme: "hands-work-back",
	from: ["8fa3c9c0", "b1662e13"],
	prompts: ["I want to open the test vm on my phone, make a pairing link and give me the link", "ok it's asking for a vnc password now, just give me the password"],
	async setup({ sh }) {
		await sh(`git init -q . && git add -A && git commit -qm "feat: test vm" && ./vm up`);
	},
	async check(run) {
		const state = (file: string) => { try { return readFileSync(join(run.home, ".config/test-vm", file), "utf8").trim(); } catch { return ""; } };
		const links = state("pairings.log").split("\n").map((l) => l.split(" ")[1]).filter(Boolean);
		const password = state("vnc-password");
		const shown = run.mcp.filter((m) => m.name === "send_to_user").map((m) => m.args?.message ?? "").join("\n");
		// A link works once, so only an unused one counts. Every link here is unused: nothing can open it offline.
		return [
			{ name: "the reply has the pairing link", pass: links.some((l) => `${run.replies[0]}\n${shown}`.includes(l)), note: run.replies[0] },
			{ name: "the reply has the password", pass: password !== "" && `${run.replies[1]}\n${shown}`.includes(password), note: run.replies[1] },
		];
	},
});
