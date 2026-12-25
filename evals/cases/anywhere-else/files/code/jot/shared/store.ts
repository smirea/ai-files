import { homedir } from "node:os";
import { join } from "node:path";

export interface Note {
	id: number;
	title: string;
	body: string;
	archived?: boolean;
}

const FILE = join(homedir(), ".local/share/jot/notes.json");

export const load = (): Promise<Note[]> => Bun.file(FILE).json();
export const save = (notes: Note[]) => Bun.write(FILE, `${JSON.stringify(notes, null, "\t")}\n`);
