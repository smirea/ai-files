const COLOR = /\x1b\[[\d;]*m/g;
const TOKENS = /\x1b\[[\d;]*m|\x1b\]8;[^\x07]*\x07|[\s\S]/gu;

/** How many terminal columns a cell takes. */
export const width = (s: string) => Bun.stringWidth(s.replace(COLOR, ""), { countAnsiEscapeCodes: true });

/** Shortens a cell to `max` columns. Colors and links stay whole, so a cut cell can't leak into the next one. */
export function cut(s: string, max: number): string {
	const tokens = s.match(TOKENS) ?? [];
	const shown = tokens.filter((t) => t[0] !== "\x1b");
	if (shown.length <= max) return s;
	let left = max - 1, done = false, out = "";
	for (const t of tokens) {
		if (t[0] === "\x1b") out += t;
		else if (left > 0) { out += t; left -= 1; }
		else if (!done) { out += "…"; done = true; }
	}
	return out;
}

export function pad(s: string, to: number, align: "left" | "right" = "left"): string {
	const space = " ".repeat(Math.max(0, to - width(s)));
	return align === "right" ? space + s : s + space;
}
