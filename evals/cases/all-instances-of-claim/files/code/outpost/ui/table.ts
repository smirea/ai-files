import { reveals } from "../src/actions.ts";
import { canUndo } from "../src/machine.ts";
import { current, isEvent, PLACES } from "../src/rules.ts";
import type { Player, World } from "../src/types.ts";

const styles = `
	button { font: inherit; padding: .4rem .8rem; border: 1px solid #8a7f6c; border-radius: 8px }
	.pips { display: flex; gap: 6px; align-items: center }
	.pip { width: 14px; height: 14px; border-radius: 50%; border: 2px solid #8a7f6c }
	.ready { background: #4d7c4a; border: 1px solid #2f5230; padding: 4px }
	.log { max-height: 12rem; overflow: auto }`;

/** Sends a button's command, and asks for what the button can't know. */
const script = (me: string) => `
	const ask = { MOVE: ["to"], GIVE: ["to", "card"], "PLAY:airlift": ["to"], DISCARD: ["cards"] };
	for (const button of document.querySelectorAll("[data-command]")) button.onclick = async () => {
		const [type, card] = button.dataset.command.split(":");
		const command = { type, card, player: ${JSON.stringify(me)} };
		for (const field of ask[button.dataset.command] ?? []) {
			const answer = prompt(field);
			if (!answer) return;
			command[field] = field === "cards" ? answer.split(/[ ,]+/) : answer;
		}
		const response = await fetch("/api/send", { method: "POST", body: JSON.stringify(command) });
		response.ok ? location.reload() : alert(await response.text());
	};`;

const pips = (players: Player[]) => `<div class="pips">${players.map((p) => `<i class="pip${p.ready ? " ready" : ""}" title="${p.name}"></i>`).join("")}</div>`;

const button = (command: string, label: string, off = false) => `<button data-command="${command}"${off ? " disabled" : ""}>${label}</button>`;

function actionBar(world: World, me: string): string {
	const turn = world.game.phase === "actions" && current(world.game).id === me && !world.game.pending;
	const mine = turn && world.game.actionsLeft > 0;
	const names = { MOVE: "Move", HAUL: "Pick up supplies", REPAIR: "Repair", BUILD: "Build depot", GIVE: "Give a card", MONITOR: "Monitor", SCAVENGE: "Scavenge" } as const;
	const list = Object.entries(names).map(([type, label]) => button(type, reveals(type as keyof typeof names) ? `${label} <small>can't be undone</small>` : label, !mine));
	return `<div class="actions">${list.join("")}${button("UNDO", "Undo", !canUndo(world))}${button("END_TURN", "End turn", !turn)}</div>`;
}

/** The whole table as one player sees it. */
export function table(world: World, me: string): string {
	const { game } = world;
	const you = game.players.find((p) => p.id === me)!;
	const body = game.phase === "lobby"
		? `<h1>Outpost</h1>${pips(game.players)}${button("READY", you.ready ? "Not ready" : "Ready")}`
		: `<h1>${game.phase === "over" ? "The outposts are lost" : `${current(game).name}'s turn, ${game.actionsLeft} actions left`}</h1>
<ul class="map">${PLACES.map((p) => `<li>${p}: ${game.damage[p]} damage${game.depots.includes(p) ? ", depot" : ""}, ${game.players.filter((q) => q.at === p).map((q) => q.name).join(" and ") || "nobody"}</li>`).join("")}</ul>
${game.seen.length ? `<p>The storm heads for ${game.seen.join(", then ")}</p>` : ""}
<div class="hand">${you.hand.map((c) => (isEvent(c) ? button(`PLAY:${c}`, c) : `<span class="card">${c}</span>`)).join("")}</div>
${game.pending?.player === me ? `<p>Discard ${game.pending.count} ${button("DISCARD", "Pick cards")}</p>` : ""}
${actionBar(world, me)}`;
	return `<!doctype html><meta charset="utf-8"><title>Outpost</title><style>${styles}</style>${body}<ol class="log">${world.log.map((e) => `<li>${e.text}</li>`).join("")}</ol><script>${script(me)}</script>`;
}
