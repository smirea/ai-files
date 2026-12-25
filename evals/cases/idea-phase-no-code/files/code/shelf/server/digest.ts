import type { Link } from "./db.ts";
import { ask } from "./gemini.ts";

/** A few sentences on what was saved this week. */
export function writeDigest(links: Link[]): Promise<string> {
	const list = links.map((l) => `- ${l.name} (${l.url})`).join("\n");
	return ask(`Sum up what these saved links are about in three sentences.\n\n${list}`);
}
