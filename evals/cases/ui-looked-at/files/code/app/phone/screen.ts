import { bars, days, type Trip } from "../src/itinerary.ts";

const WIDTH = 390, TOP = 84, LINE = 22, HEAD = 40;
const tones = [["#c8eae6", "#17695e"], ["#ffd9be", "#9a4629"], ["#dcdbf7", "#534f9a"]];
const text = (s: string) => Bun.escapeHTML(s);

/** The phone screen. The app draws it itself, so every position is worked out here. */
export function screen(trip: Trip): string {
	const list = days(trip);
	const tops = [TOP];
	for (const d of list) tops.push(tops.at(-1)! + HEAD + Math.max(1, d.plans.length) * LINE + 12);
	const rows = list.map((d, i) => `
	<line x1="52" x2="${WIDTH}" y1="${tops[i]}" y2="${tops[i]}" stroke="#e4e0d6"/>
	<text x="52" y="${tops[i] + 26}" font-size="15" font-weight="700">${text(d.label)}</text>
	${(d.plans.length ? d.plans : [{ time: "", what: "Nothing planned" }]).map((p, n) => `<text x="52" y="${tops[i] + HEAD + 12 + n * LINE}" font-size="15"><tspan fill="#7a857f">${p.time}</tspan><tspan x="${p.time ? 104 : 52}">${text(p.what)}</tspan></text>`).join("")}`);
	const stays = bars(trip).map((b, i) => {
		const y = tops[b.first] + 4, height = tops[b.last + 1] - 4 - y, [fill, ink] = tones[i % 3];
		return `
	<rect x="14" y="${y}" width="26" height="${height}" rx="8" fill="${fill}"/>
	<text transform="translate(22 ${y + 12}) rotate(90)" font-size="13" font-weight="600" fill="${ink}">${text(b.name)}</text>`;
	});
	return `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${tops.at(-1)! + 30}" font-family="system-ui" fill="#22302e">
	<rect width="100%" height="100%" fill="#fbfaf7"/>
	<text x="20" y="54" font-size="26" font-weight="700">${text(trip.title)}</text>${rows.join("")}${stays.join("")}
</svg>
`;
}
