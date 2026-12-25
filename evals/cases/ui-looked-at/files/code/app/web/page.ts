import { bars, days, type Trip } from "../src/itinerary.ts";

const text = (s: string) => Bun.escapeHTML(s);

export function page(trip: Trip, css: string): string {
	const rows = days(trip).map((d, i) => `
		<section class="day" style="grid-row:${i + 1}">
			<h2>${text(d.label)}</h2>
			<ul>${d.plans.map((p) => `<li><time>${p.time}</time> ${text(p.what)}</li>`).join("") || `<li class="free">Nothing planned</li>`}</ul>
		</section>`);
	const stays = bars(trip).map((b, i) => `
		<div class="bar tone-${i % 3}" style="grid-row:${b.first + 1} / ${b.last + 2}"><span class="name">${text(b.name)}</span></div>`);
	return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<title>${text(trip.title)}</title>
<style>${css}</style>
</head>
<body>
<main>
	<h1>${text(trip.title)}</h1>
	<div class="days">${stays.join("")}${rows.join("")}
	</div>
</main>
</body>
</html>
`;
}
