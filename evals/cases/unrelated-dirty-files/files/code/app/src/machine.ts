import { CARDS, HAND_LIMIT } from "./cards.ts";

export interface Table {
	deck: string[];
	discard: string[];
	hands: Record<string, string[]>;
	coins: Record<string, number>;
	turn: string;
	actionsLeft: number;
	/** Someone must choose cards to discard before play goes on. */
	pending?: { player: string; discard: number };
}

export interface State {
	table: Table;
	/** Tables to go back to, newest last. Emptied when the turn ends. */
	history: Table[];
}

export type Action =
	| { type: "draw"; count: number }
	| { type: "play"; card: string }
	| { type: "decide"; cards: string[] }
	| { type: "endTurn" }
	| { type: "undo" };

export const ACTIONS_PER_TURN = 3;

export function newGame(players: string[], deck: string[]): State {
	const table: Table = {
		deck: [...deck],
		discard: [],
		hands: Object.fromEntries(players.map((p) => [p, []])),
		coins: Object.fromEntries(players.map((p) => [p, 0])),
		turn: players[0]!,
		actionsLeft: ACTIONS_PER_TURN,
	};
	return { table, history: [] };
}

export const canUndo = (state: State) => state.history.length > 0;

/** Applies a step and starts a fresh history from it. */
const change = (state: State, edit: (table: Table) => void): State => {
	const table = structuredClone(state.table);
	edit(table);
	return { table, history: [] };
};

/** Applies a step the player can take back. */
const undoable = (state: State, edit: (table: Table) => void): State => ({
	table: change(state, edit).table,
	history: [...state.history, state.table],
});

const spend = (table: Table) => {
	if (table.actionsLeft === 0) throw new Error("no actions left");
	table.actionsLeft -= 1;
};

function draw(state: State, count: number): State {
	return undoable(state, (table) => {
		spend(table);
		const hand = table.hands[table.turn]!;
		hand.push(...table.deck.splice(0, count));
		if (hand.length > HAND_LIMIT) table.pending = { player: table.turn, discard: hand.length - HAND_LIMIT };
	});
}

function play(state: State, card: string): State {
	return undoable(state, (table) => {
		spend(table);
		const hand = table.hands[table.turn]!;
		const at = hand.indexOf(card);
		if (at < 0) throw new Error(`${card} is not in hand`);
		hand.splice(at, 1);
		table.discard.push(card);
		table.coins[table.turn]! += CARDS[card] ?? 0;
	});
}

function decide(state: State, cards: string[]): State {
	const { pending } = state.table;
	if (!pending) throw new Error("nothing to decide");
	if (cards.length !== pending.discard) throw new Error(`discard ${pending.discard}`);
	return change(state, (table) => {
		const hand = table.hands[pending.player]!;
		for (const card of cards) {
			const at = hand.indexOf(card);
			if (at < 0) throw new Error(`${card} is not in hand`);
			table.discard.push(...hand.splice(at, 1));
		}
		delete table.pending;
	});
}

function endTurn(state: State): State {
	return change(state, (table) => {
		const players = Object.keys(table.hands);
		table.turn = players[(players.indexOf(table.turn) + 1) % players.length]!;
		table.actionsLeft = ACTIONS_PER_TURN;
	});
}

function undo(state: State): State {
	const table = state.history.at(-1);
	if (!table) throw new Error("nothing to undo");
	return { table, history: state.history.slice(0, -1) };
}

export function reduce(state: State, action: Action): State {
	if (state.table.pending && action.type !== "decide" && action.type !== "undo") throw new Error("a decision is waiting");
	switch (action.type) {
		case "draw":
			return draw(state, action.count);
		case "play":
			return play(state, action.card);
		case "decide":
			return decide(state, action.cards);
		case "endTurn":
			return endTurn(state);
		case "undo":
			return undo(state);
	}
}
