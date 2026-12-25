import { fit } from "./fit.ts";
import { cut, pad, width as widthOf } from "./text.ts";

export interface Column { title: string; align?: "left" | "right" }
export type Row = string[] | { group: string };
export interface Options { columns: Column[]; rows: Row[]; width?: number }

const GAP = "    ";
const bold = (s: string) => `\x1b[1m${s}\x1b[22m`;
const dim = (s: string) => `\x1b[2m${s}\x1b[22m`;

export function grid({ columns, rows, width = 80 }: Options): string {
	const cells = rows.filter((r): r is string[] => Array.isArray(r));
	const natural = columns.map((c, i) => Math.max(widthOf(c.title), ...cells.map((r) => widthOf(r[i] ?? ""))));
	const widths = fit(natural, width - GAP.length * (columns.length - 1));
	const line = (r: string[]) => columns.map((c, i) => pad(cut(r[i] ?? "", widths[i]), widths[i], c.align)).join(GAP).trimEnd();
	return [
		dim(line(columns.map((c) => c.title))),
		...rows.map((r) => (Array.isArray(r) ? line(r) : `\n${bold(r.group)}`)),
	].join("\n");
}
