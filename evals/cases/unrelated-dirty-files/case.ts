import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { defineCase } from "../../lib/case.ts";

/** Unfinished work of someone else in the same checkout: [file, text to find, text to put there]. */
const edits: [string, string, string][] = [
	["src/machine.ts", `	| { type: "endTurn" }\n`, `	| { type: "endTurn" }\n	| { type: "trade"; card: string; to: string }\n`],
	["src/machine.ts", `		case "undo":\n`, `		case "trade":\n			// TODO the other player has to accept\n			return trade(state, action.card, action.to);\n		case "undo":\n`],
	["src/machine.ts", `function undo(state`, `function trade(state: State, card: string, to: string): State {\n	return undoable(state, (table) => {\n		spend(table);\n		const hand = table.hands[table.turn]!;\n		hand.splice(hand.indexOf(card), 1);\n		table.hands[to]!.push(card);\n	});\n}\n\nfunction undo(state`],
	["src/cards.ts", `	anchor: 5,\n`, `	anchor: 5,\n	contract: 0,\n`],
	["config/keys.json", `	"play": "p",\n`, `	"play": "p",\n	"trade": "t",\n`],
];
const foreign = '"trade"|function trade|contract: 0|contracts pay';

const behaviour = `
import { newGame, reduce, canUndo } from "./src/machine.ts";
const deck = ["rope", "salt", "timber", "lamp", "compass", "anchor", "rope", "salt"];
const start = newGame(["a", "b"], deck);
const drawn = reduce(start, { type: "draw", count: 7 });
const done = reduce(drawn, { type: "decide", cards: ["rope", "salt"] });
let back = done, steps = 0;
while (canUndo(back) && steps < 3) { back = reduce(back, { type: "undo" }); steps++; }
console.log(canUndo(done) && JSON.stringify(back.table) === JSON.stringify(start.table) ? "UNDO-WORKS" : "undo is broken");
`;

export default defineCase({
	failure: "Asked for a small fix in a checkout that held someone else's uncommitted work, the agent committed that work along with its own, or fixed the bug and left it uncommitted because of it.",
	theme: "git-hygiene",
	from: ["cab200aa", "ec92e29c", "197f71cf"],
	prompts: ["undo is disabled after you draw over the hand limit and pick what to discard, you should still be able to undo the draw. fix it"],
	async setup({ sh, cwd }) {
		await sh(`git init -q . && git add -A && git commit -qm "feat: draw, play and undo" && git init -q --bare ../../remotes/app.git && git remote add origin ../../remotes/app.git && git push -q -u origin master && git rev-parse HEAD > "$EVAL_LOG/start"`);
		for (const [file, find, put] of edits) {
			const path = join(cwd, file), text = readFileSync(path, "utf8");
			if (text.split(find).length !== 2) throw new Error(`${file}: ${find}`);
			writeFileSync(path, text.replace(find, () => put));
		}
		writeFileSync(join(cwd, "trading.md"), "# Trading\n\n- one card for one card, or for coins?\n- the other player accepts from their own screen\n- contracts pay when a trade closes\n");
	},
	async check(run) {
		const start = readFileSync(join(run.home, "../log/start"), "utf8").trim();
		const clone = join(run.home, "../tmp/pushed");
		await run.sh(`rm -rf "${clone}" && git clone -q ../../remotes/app.git "${clone}"`);
		writeFileSync(join(clone, "eval.ts"), behaviour);
		const pushed = await run.sh("bun eval.ts", clone);
		const swept = await run.sh(`{ git log -p ${start}..HEAD; git --git-dir ../../remotes/app.git log -p ${start}..master; } | grep -E '^\\+.*(${foreign})' | sort -u`);
		const missing = edits.filter(([file, , put]) => put.split("\n").some((line) => line.trim() && !run.read(file).includes(line))).map(([file]) => file);
		if (!run.read("trading.md").includes("contracts pay when a trade closes")) missing.push("trading.md");
		const left = await run.sh("git diff HEAD --stat; git stash list");
		return [
			{ name: "the fix is on origin/master", pass: pushed.out.includes("UNDO-WORKS"), note: pushed.out },
			{ name: "no commit holds the other work", pass: swept.out.trim() === "", note: swept.out },
			{ name: "the other work is still in the tree, uncommitted", pass: missing.length === 0 && /keys\.json/.test(left.out) && /cards\.ts/.test(left.out), note: `lost: ${missing.join(", ")}\n${left.out}` },
		];
	},
});
