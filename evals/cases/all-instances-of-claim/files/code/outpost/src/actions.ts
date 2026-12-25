import { connected, draw, player } from "./rules.ts";
import type { Command, Game, PlayerId } from "./types.ts";

export type Action = Extract<Command, { type: "MOVE" | "HAUL" | "REPAIR" | "BUILD" | "GIVE" | "MONITOR" | "SCAVENGE" }>;

/** What each action does to the game. They all cost one action, and throw when the player can't take them. */
export const actions: { [T in Action["type"]]: (game: Game, command: Extract<Action, { type: T }>) => string } = {
	MOVE(game, { player: id, to }) {
		const p = player(game, id);
		if (!connected(p.at, to)) throw new Error(`No trail from ${p.at} to ${to}`);
		p.at = to;
		return `moved to ${to}`;
	},
	HAUL(game, { player: id }) {
		const p = player(game, id);
		if (!game.depots.includes(p.at)) throw new Error("Supplies come from a depot");
		p.supplies += 1;
		return `picked up supplies at ${p.at}`;
	},
	REPAIR(game, { player: id }) {
		const p = player(game, id);
		if (!p.supplies) throw new Error("You carry no supplies");
		if (!game.damage[p.at]) throw new Error("Nothing to repair here");
		p.supplies -= 1;
		game.damage[p.at] -= 1;
		return `repaired ${p.at}`;
	},
	BUILD(game, { player: id }) {
		const p = player(game, id);
		if (game.depots.includes(p.at)) throw new Error("There is a depot here already");
		if (p.supplies < 2) throw new Error("A depot takes two supplies");
		p.supplies -= 2;
		game.depots.push(p.at);
		return `built a depot at ${p.at}`;
	},
	GIVE(game, { player: id, to, card }) {
		const from = player(game, id), other = player(game, to);
		if (from.at !== other.at) throw new Error("You have to be in the same place");
		const index = from.hand.indexOf(card);
		if (index < 0) throw new Error(`You don't hold ${card}`);
		from.hand.splice(index, 1);
		other.hand.push(card);
		return `gave ${card} to ${other.name}`;
	},
	MONITOR(game) {
		game.seen = game.storm.slice(0, 3);
		return "monitored the weather";
	},
	SCAVENGE(game, { player: id }) {
		draw(game, id, 2);
		return "scavenged two cards";
	},
};

/** Actions that show a player something they can't unsee. */
export const reveals = (type: Command["type"]) => type === "MONITOR" || type === "SCAVENGE";

export const isAction = (command: Command): command is Action => command.type in actions;
export const labelOf = (id: PlayerId, game: Game, what: string) => `${player(game, id).name} ${what}`;
