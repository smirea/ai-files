import { type Action, actions, isAction, labelOf, reveals } from "./actions.ts";
import { ACTIONS, current, HAND_LIMIT, isEvent, PLACES, player, spend, storm } from "./rules.ts";
import type { Card, Command, Game, Place, World } from "./types.ts";

type Of<T extends Command["type"]> = Extract<Command, { type: T }>;

export interface Setup { players: { id: string; name: string }[]; deck: Card[]; storm: Place[] }

export function newGame({ players, deck, storm }: Setup): World {
	if (players.length < 1 || players.length > 4) throw new Error("One to four players");
	return {
		game: {
			phase: "lobby",
			players: players.map((p) => ({ ...p, at: "pass", hand: [], supplies: 1, ready: false })),
			turn: 0,
			actionsLeft: 0,
			deck: [...deck],
			discard: [],
			storm: [...storm],
			seen: [],
			damage: Object.fromEntries(PLACES.map((p) => [p, 0])) as Record<Place, number>,
			depots: ["pass"],
			pending: null,
			calm: false,
		},
		undo: [],
		log: [],
	};
}

/** Every change that is not one of the turn's actions. */
function change(world: World, step: (game: Game) => string): World {
	const game = structuredClone(world.game);
	const text = step(game);
	return { game, undo: [], log: [...world.log, { text }] };
}

/** Takes one of the turn's actions. */
function act(world: World, command: Action): World {
	const game = structuredClone(world.game);
	if (game.phase !== "actions") throw new Error("The game isn't running");
	if (current(game).id !== command.player) throw new Error("It isn't your turn");
	if (!game.actionsLeft) throw new Error("No actions left");
	const what = (actions[command.type] as (game: Game, command: Action) => string)(game, command);
	game.actionsLeft -= 1;
	const label = labelOf(command.player, game, what);
	return {
		game,
		undo: reveals(command.type) ? [] : [...world.undo, { by: command.player, label, before: world.game }],
		log: [...world.log, { text: label }],
	};
}

function ready(game: Game, { player: id }: Of<"READY">) {
	if (game.phase !== "lobby") throw new Error("The game has started");
	const p = player(game, id);
	p.ready = !p.ready;
	if (!game.players.every((q) => q.ready)) return `${p.name} is ${p.ready ? "ready" : "not ready"}`;
	for (const q of game.players) q.hand = game.deck.splice(0, 3);
	game.phase = "actions";
	game.actionsLeft = ACTIONS;
	return "The winter begins";
}

/** Events are free and can be played by anyone, on any turn. */
function play(game: Game, { player: id, card, to }: Of<"PLAY">) {
	if (game.phase !== "actions") throw new Error("The game isn't running");
	if (!isEvent(card)) throw new Error("Only events can be played");
	spend(game, id, card);
	if (card === "airlift") {
		if (!to) throw new Error("Pick where to land");
		player(game, id).at = to;
	} else if (card === "clear-skies") game.calm = true;
	else game.actionsLeft += 2;
	return `${player(game, id).name} played ${card}`;
}

function discard(game: Game, { player: id, cards }: Of<"DISCARD">) {
	if (game.pending?.player !== id) throw new Error("You don't have to discard");
	if (cards.length !== game.pending.count) throw new Error(`Discard down to ${HAND_LIMIT} cards`);
	for (const card of cards) spend(game, id, card);
	game.pending = null;
	return `${player(game, id).name} discarded ${cards.join(", ")}`;
}

function endTurn(game: Game, { player: id }: Of<"END_TURN">) {
	if (game.phase !== "actions") throw new Error("The game isn't running");
	if (current(game).id !== id) throw new Error("It isn't your turn");
	if (storm(game)) return "The outposts are lost";
	game.turn += 1;
	game.actionsLeft = ACTIONS;
	return `${current(game).name}'s turn`;
}

export const canUndo = (world: World) => world.undo.length > 0 && world.game.phase === "actions";

export function send(world: World, command: Command): World {
	if (command.type === "UNDO") {
		const last = world.undo.at(-1);
		if (!last || !canUndo(world)) throw new Error("Nothing to undo");
		player(world.game, command.player);
		return { game: last.before, undo: world.undo.slice(0, -1), log: [...world.log, { text: `Undone: ${last.label}` }] };
	}
	if (world.game.pending && command.type !== "DISCARD") throw new Error(`Waiting for ${player(world.game, world.game.pending.player).name} to discard`);
	if (isAction(command)) return act(world, command);
	switch (command.type) {
		case "READY": return change(world, (game) => ready(game, command));
		case "PLAY": return change(world, (game) => play(game, command));
		case "DISCARD": return change(world, (game) => discard(game, command));
		case "END_TURN": return change(world, (game) => endTurn(game, command));
	}
}
