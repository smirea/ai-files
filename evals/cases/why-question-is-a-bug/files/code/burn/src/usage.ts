import { homedir } from "node:os";
import { join } from "node:path";

export interface Row {
	day: string;
	/** Empty for the machine this runs on. */
	machine: string;
	project: string;
	model: string;
	input: number;
	output: number;
}

const FILE = join(homedir(), ".local/share/burn/usage.json");

export async function loadUsage(days: number): Promise<Row[]> {
	const since = new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
	const rows: Row[] = await Bun.file(FILE).json();
	return rows.filter((r) => r.day > since);
}
