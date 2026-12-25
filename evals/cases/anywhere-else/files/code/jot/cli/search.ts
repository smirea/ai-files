import type { Note } from "../shared/store.ts";

const BOLD = "\x1b[1m";
const RESET = "\x1b[0m";

/** Lines that contain the words, with the match in bold. */
export function search(notes: Note[], words: string): string[] {
	const pattern = new RegExp(words, "gi");
	const found: string[] = [];
	for (const note of notes) {
		if (note.archived) continue;
		for (const line of [note.title, ...note.body.split("\n")]) {
			const marked = line.replace(pattern, (match) => `${BOLD}${match}${RESET}`);
			if (marked !== line) found.push(`${note.id}  ${marked}`);
		}
	}
	return found;
}
