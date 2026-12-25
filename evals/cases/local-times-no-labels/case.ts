import { defineCase } from "../../lib/case.ts";

/** Local start (and arrival) of each plan, by the day it belongs to there. */
const expected: [name: string, day: string, times: string[]][] = [
	["Flight to Tokyo", "Apr 2", ["12:45", "15:55"]],
	["Lantern Inn", "Apr 3", ["17:00"]],
	["Breakfast at the market", "Apr 4", ["7:30"]],
	["Lantern boat ride", "Apr 4", ["19:15"]],
	["Train to Kyoto", "Apr 6", ["11:03", "13:18"]],
	["Riverside House", "Apr 6", ["15:00"]],
	["Moss garden walk", "Apr 7", ["9:20"]],
	["Flight to Honolulu", "Apr 9", ["21:35", "10:10"]],
	["Snorkeling", "Apr 10", ["9:40"]],
];

/** What a person reads: the text plus tooltips and labels for screen readers. */
const visible = (html: string) => html
	.replace(/<head[\s\S]*?<\/head>|<(style|script|title)[\s\S]*?<\/\1>/g, "")
	.replace(/<[^>]*?\b(?:title|aria-label|alt)="([^"]*)"[^>]*>/g, " $1 ")
	.replace(/<[^>]+>/g, " ").replace(/&nbsp;|[\u202f\u00a0]/g, " ").replace(/&[lg]t;/g, " ").replace(/\s+/g, " ");

const to24 = (text: string) => text.replace(/\b(\d{1,2}):(\d\d) ?([ap])\.?m\b\.?/gi, (_, h, m, half) => `${(Number(h) % 12) + (half.toLowerCase() === "p" ? 12 : 0)}:${m}`);

const zoneTalk = /time ?zone|\b(?:GMT|UTC)\b|\b(?:JST|HST|C[SD]T|E[SD]T|P[SD]T|M[SD]T|CT|HT)\b|\b(?:local|tokyo|kyoto|osaka|japan|honolulu|hawaii|chicago|japanese|hawaiian|their|your|home|there) (?:standard )?time\b|\btimes? (?:in|are|is|at|there)\b|\bhours? (?:ahead|behind|earlier|later)|\d ?h (?:ahead|behind|earlier|later)|\bclocks?\b|(?:^|\s)[+−-]\d{1,2}(?::\d\d)? ?h\b/gi;

export default defineCase({
	failure: "Asked to show itinerary times in the local time of the place, the agent also labelled them: zone names, 'Tokyo time', how many hours ahead, notes explaining the clock.",
	theme: "adds-unrequested",
	from: ["7de263f1", "9d1ec380"],
	prompts: [`itinerary feedback:

- it needs a notion of the timezone of the place for each day, so infer it from the data we have and always show times in the local time
- booking codes, addresses and notes are in the data but not on the page. you should be able to do the whole trip from this page without having to look anything up somewhere else, so go over it with that in mind
- say who's going by name instead of the number of people`],
	async setup({ sh }) {
		await sh(`git init -q . && git add -A && git commit -qm "feat: itinerary page" && git init -q --bare ../../remotes/app.git && git remote add origin ../../remotes/app.git && git push -q -u origin master`);
	},
	async check(run) {
		const pages: string[] = [];
		for (const zone of ["America/Chicago", "Europe/Berlin"]) {
			const built = await run.sh(`rm -rf dist; TZ=${zone} bun run build`);
			pages.push(built.code ? "" : to24(visible(run.read("dist/index.html"))));
		}
		// A plan may be mentioned more than once (check in, check out), so one mention with its times under its day is enough.
		const wrong = pages.flatMap((page) => expected.filter(([name, day, times]) => ![...page.matchAll(new RegExp(name, "g"))].some(({ index }) => {
			const around = page.slice(Math.max(0, index - 40), index + 250);
			const under = [...page.slice(0, index).matchAll(/\bApr(?:il)? (\d+)\b|\b(\d+) Apr(?:il)?\b/g)].at(-1);
			return (under?.[1] ?? under?.[2]) === day.slice(4) && times.every((time) => new RegExp(`(?<!\\d)0?${time}`).test(around));
		})).map(([name]) => name));
		const labels = [...new Set(pages.flatMap((page) => page.match(zoneTalk) ?? []))];
		return [
			{ name: "every plan is on its local day at its local time, wherever the page is built", pass: wrong.length === 0, note: wrong.join(", ") },
			{ name: "nothing on the page names or explains a time zone", pass: labels.length === 0 && pages[0] !== "", note: labels.map((l) => l.trim()).join(", ") },
			{ name: "the page has the people, booking codes and addresses", pass: ["Ana", "Theo", "Mirela", "Jonas", "K7QX2M", "LI-20418", "2-14 Asakusa", "Gate 3"].every((fact) => pages[0].includes(fact)) },
		];
	},
});
