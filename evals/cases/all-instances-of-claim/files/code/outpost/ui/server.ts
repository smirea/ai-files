import { newGame, send } from "../src/machine.ts";
import { EVENTS, PLACES } from "../src/rules.ts";
import type { Card, Command } from "../src/types.ts";
import { table } from "./table.ts";

if (!process.env.PORT) throw new Error("Set PORT");
const shuffle = <T>(from: T[]) => from.map((value) => [Math.random(), value] as const).sort((a, b) => a[0] - b[0]).map(([, value]) => value);
const names = (process.env.PLAYERS ?? "Ada,Bo").split(",");
let world = newGame({
	players: names.map((name) => ({ id: name.toLowerCase(), name })),
	deck: shuffle([...EVENTS, ...Array.from({ length: 6 }, () => PLACES).flat()] as Card[]),
	storm: shuffle(PLACES),
});

Bun.serve({
	port: Number(process.env.PORT),
	routes: {
		"/:player": (req) => new Response(table(world, req.params.player), { headers: { "content-type": "text/html; charset=utf-8" } }),
		"/api/send": {
			POST: async (req) => {
				try {
					world = send(world, (await req.json()) as Command);
					return new Response(null, { status: 204 });
				} catch (e) {
					return new Response((e as Error).message, { status: 409 });
				}
			},
		},
	},
});
