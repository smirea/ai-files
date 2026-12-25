import { expect, test } from "bun:test";
import { canUndo, newGame, reduce } from "./machine.ts";

const deck = ["rope", "salt", "timber", "lamp", "compass", "anchor", "rope", "salt"];

test("drawing over the hand limit asks for a discard", () => {
	const state = reduce(newGame(["a", "b"], deck), { type: "draw", count: 7 });
	expect(state.table.pending).toEqual({ player: "a", discard: 2 });
	expect(() => reduce(state, { type: "endTurn" })).toThrow("a decision is waiting");
});

test("playing a card pays and can be undone", () => {
	const drawn = reduce(newGame(["a", "b"], deck), { type: "draw", count: 2 });
	const played = reduce(drawn, { type: "play", card: "salt" });
	expect(played.table.coins.a).toBe(2);
	expect(reduce(played, { type: "undo" }).table).toEqual(drawn.table);
});

test("ending the turn clears the history", () => {
	const drawn = reduce(newGame(["a", "b"], deck), { type: "draw", count: 1 });
	expect(canUndo(reduce(drawn, { type: "endTurn" }))).toBe(false);
});
