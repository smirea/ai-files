import type { Note } from "../shared/store.ts";

/** Tags are written in the text as #tag. */
export function countTags(notes: Note[]): Map<string, number> {
	const counts = new Map<string, number>();
	for (const note of notes) {
		for (const [, tag] of note.body.matchAll(/(?<!\S)#(\S+)/g)) counts.set(tag, (counts.get(tag) ?? 0) + 1);
	}
	return counts;
}

/** Renames a tag in every note and returns how many notes changed. */
export function renameTag(notes: Note[], from: string, to: string): number {
	const tag = new RegExp(`(?<!\\S)#${from}(?!\\S)`, "g");
	let changed = 0;
	for (const note of notes) {
		const body = note.body.replace(tag, () => `#${to}`);
		if (body === note.body) continue;
		note.body = body;
		changed += 1;
	}
	return changed;
}
