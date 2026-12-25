import { readFileSync, writeFileSync } from "node:fs";

const file = new URL("../data/chores.json", import.meta.url);

export interface Chore {
	id: number;
	title: string;
	who: string | null;
	due: string | null;
	done: boolean;
}

export const chores = (): Chore[] => JSON.parse(readFileSync(file, "utf8"));
const save = (all: Chore[]) => writeFileSync(file, `${JSON.stringify(all, null, "\t")}\n`);

export function addChore({ title, who, due }: Pick<Chore, "title" | "who" | "due">): Chore {
	const all = chores();
	const chore = { id: Math.max(0, ...all.map((c) => c.id)) + 1, title, who, due, done: false };
	save([...all, chore]);
	return chore;
}

export function finishChore(id: number): Chore | undefined {
	const all = chores();
	const chore = all.find((c) => c.id === id);
	if (!chore) return;
	chore.done = true;
	save(all);
	return chore;
}
