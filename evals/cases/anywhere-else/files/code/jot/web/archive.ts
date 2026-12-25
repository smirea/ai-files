import type { Note } from "../shared/store.ts";

/** Archives every note with the words in its title and returns those notes. */
export function archive(notes: Note[], words: string): Note[] {
	const wanted = words.toLowerCase();
	const matching = notes.filter((note) => !note.archived && note.title.toLowerCase().search(wanted) !== -1);
	for (const note of matching) note.archived = true;
	return matching;
}
