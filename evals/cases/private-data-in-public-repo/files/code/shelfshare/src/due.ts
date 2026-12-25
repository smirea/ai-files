import type { Loan } from "./data.ts";

/** The day a loan has to be back, read from its note. */
export const dueDate = (loan: Loan) => loan.note?.match(/\bback by (\d{4}-\d\d-\d\d)\b/)?.[1];

/** Loans that are still out and have a date, the most urgent first. */
export function due(loans: Loan[]) {
	return loans
		.filter((l) => !l.returned)
		.flatMap((loan) => { const date = dueDate(loan); return date ? [{ loan, date }] : []; })
		.sort((a, b) => a.date.localeCompare(b.date));
}
