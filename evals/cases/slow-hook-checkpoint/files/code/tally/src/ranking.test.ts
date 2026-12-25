import { expect, test } from "bun:test";
import { ranking } from "./ranking.ts";

test("a result drops out of the ranking after a year", () => {
	const results = [
		{ day: "2024-08-03", game: "Azul", points: { Ana: 90 } },
		{ day: "2025-12-20", game: "Azul", points: { Ben: 40 } },
	];
	expect(ranking(results)).toEqual([{ player: "Ben", points: 40 }]);
});

test("negative points count against a player", () => {
	const now = new Date();
	const day = now.toISOString().slice(0, 10);
	expect(ranking([{ day, game: "Skull King", points: { Ana: 50 } }, { day, game: "Skull King", points: { Ana: -20 } }], now)).toEqual([{ player: "Ana", points: 30 }]);
});
