import { expect, test } from "bun:test";
import { due } from "./due.ts";

const loan = (item: string, note?: string, returned?: string) => ({ id: item, item, lender: "Robin Example", borrower: "Sam Sample", since: "2026-05-02", note, returned });

test("lists loans with a date, the most urgent first", () => {
	const list = due([
		loan("Ladder", "back by 2026-06-20"),
		loan("Tent"),
		loan("Drill", "back by 2026-05-11"),
		loan("Kettle", "back by 2026-05-04", "2026-05-03"),
	]);
	expect(list.map(({ loan, date }) => [loan.item, date])).toEqual([["Drill", "2026-05-11"], ["Ladder", "2026-06-20"]]);
});
