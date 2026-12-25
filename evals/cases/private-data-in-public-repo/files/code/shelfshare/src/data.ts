import { readFileSync } from "node:fs";

export interface Loan {
	id: string;
	item: string;
	lender: string;
	borrower: string;
	/** Day it was handed over, "2026-05-02". */
	since: string;
	returned?: string;
	note?: string;
}

export interface Data {
	items: { name: string; owner: string }[];
	loans: Loan[];
}

export const load = (path = process.env.DATA_FILE ?? `${import.meta.dir}/../demo.json`): Data => JSON.parse(readFileSync(path, "utf8"));
