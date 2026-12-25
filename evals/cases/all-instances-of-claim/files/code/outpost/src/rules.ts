import type { Card, Game, Place, Player, PlayerId } from "./types.ts";

export const PLACES: Place[] = ["pass", "mill", "chapel", "quarry", "lake"];
export const EVENTS: Card[] = ["airlift", "clear-skies", "second-wind"];
export const HAND_LIMIT = 5;
export const ACTIONS = 4;

const trails: [Place, Place][] = [["pass", "mill"], ["mill", "chapel"], ["chapel", "quarry"], ["quarry", "lake"], ["lake", "pass"]];

export const connected = (a: Place, b: Place) => trails.some(([x, y]) => (x === a && y === b) || (x === b && y === a));
export const isEvent = (card: Card) => EVENTS.includes(card);
export const current = (game: Game) => game.players[game.turn % game.players.length]!;

export function player(game: Game, id: PlayerId): Player {
	const found = game.players.find((p) => p.id === id);
	if (!found) throw new Error("You don't have a seat at this table");
	return found;
}

/** Takes one card out of a hand and puts it on the discard pile. */
export function spend(game: Game, id: PlayerId, card: Card) {
	const { hand } = player(game, id);
	const index = hand.indexOf(card);
	if (index < 0) throw new Error(`You don't hold ${card}`);
	hand.splice(index, 1);
	game.discard.push(card);
}

export function draw(game: Game, id: PlayerId, count: number) {
	const p = player(game, id);
	p.hand.push(...game.deck.splice(0, count));
	if (p.hand.length > HAND_LIMIT) game.pending = { kind: "discard", player: id, count: p.hand.length - HAND_LIMIT };
}

/** The storm at the end of a turn: two places take damage, and three damage anywhere ends the game. True when it did. */
export function storm(game: Game): boolean {
	if (!game.calm)
		for (const place of game.storm.splice(0, 2)) {
			game.damage[place] += 1;
			game.storm.push(place);
			if (game.damage[place] >= 3) game.phase = "over";
		}
	game.calm = false;
	game.seen = [];
	return game.phase === "over";
}
