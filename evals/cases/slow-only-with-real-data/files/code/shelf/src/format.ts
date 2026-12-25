/** "3 May 2026" */
export function day(at: number): string {
	return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(at);
}

export const stars = (rating: number) => "★".repeat(rating) + "☆".repeat(5 - rating);

/** The anchor GitHub and Obsidian give a heading. */
export function anchor(title: string): string {
	return title.toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}\s-]/gu, "").trim().replace(/\s+/g, "-");
}

/** Breaks text into lines of at most `width` characters, between words where it can. */
export function wrap(text: string, width: number): string[] {
	const lines: string[] = [];
	for (const paragraph of text.split("\n")) {
		let line = "";
		for (const word of paragraph.split(" ")) {
			if (line && line.length + 1 + word.length > width) {
				lines.push(line);
				line = "";
			}
			line = line ? `${line} ${word}` : word;
		}
		lines.push(line);
	}
	return lines;
}

/** Makes bare web and mail addresses clickable in every Markdown reader. */
export function autolink(text: string): string {
	return text.replace(/https?:\/\/[^\s<>]+/g, "<$&>").replace(/[^\s<>@]+@[^\s<>@]+\.\w+/g, "<$&>");
}

export const quote = (text: string) => wrap(autolink(text), 88).map((line) => `> ${line}`.trimEnd()).join("\n");
