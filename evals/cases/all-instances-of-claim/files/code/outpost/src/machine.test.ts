import { describe, expect, test } from "bun:test";
import { canUndo, newGame, send } from "./machine.ts";
import type { Card, Command, World } from "./types.ts";

const deck: Card[] = ["mill", "airlift", "lake", "chapel", "quarry", "second-wind", "pass", "mill", "lake", "chapel"];
const start = () => run(newGame({ players: [{ id: "a", name: "Ada" }, { id: "b", name: "Bo" }], deck, storm: ["mill", "lake", "pass", "chapel", "quarry"] }), { type: "READY", player: "a" }, { type: "READY", player: "b" });
const run = (world: World, ...commands: Command[]) => commands.reduce(send, world);

describe("undo", () => {
	test("takes back one action at a time", () => {
		const before = start();
		const moved = run(before, { type: "MOVE", player: "a", to: "mill" });
		const twice = run(moved, { type: "MOVE", player: "a", to: "chapel" });
		expect(run(twice, { type: "UNDO", player: "a" }).game).toEqual(moved.game);
		expect(run(twice, { type: "UNDO", player: "a" }, { type: "UNDO", player: "b" }).game).toEqual(before.game);
	});

	test("monitoring the weather can't be undone", () => {
		expect(canUndo(run(start(), { type: "MOVE", player: "a", to: "mill" }, { type: "MONITOR", player: "a" }))).toBe(false);
	});
});

test("the storm hits the next two places after a turn", () => {
	const world = run(start(), { type: "END_TURN", player: "a" });
	expect(world.game.damage).toMatchObject({ mill: 1, lake: 1, pass: 0 });
	expect(world.game.storm).toEqual(["pass", "chapel", "quarry", "mill", "lake"]);
});

test("a hand over the limit waits for a discard", () => {
	const world = run(start(), { type: "SCAVENGE", player: "a" }, { type: "SCAVENGE", player: "a" });
	expect(world.game.pending).toEqual({ kind: "discard", player: "a", count: 2 });
	expect(() => send(world, { type: "MOVE", player: "a", to: "mill" })).toThrow("Waiting for Ada to discard");
	expect(run(world, { type: "DISCARD", player: "a", cards: ["mill", "lake"] }).game.players[0]!.hand).toHaveLength(5);
});
