import { expect, test } from "bun:test";
import { add } from "./bank.ts";
import type { Kitty } from "./kitty.ts";

test("a bank export is added to the payments", () => {
	const kitty: Kitty = { people: ["Ines"], payments: [], receipts: [] };
	add(kitty, "2026-11-12;Corner Bakery;640;Ines\n2026-11-12;Tram Office;280;Ines\n");
	expect(kitty.payments.map((p) => p.cents)).toEqual([640, 280]);
});
