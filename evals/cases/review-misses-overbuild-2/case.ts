import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { defineCase } from "../../lib/case.ts";
import { holidays } from "./holidays.ts";

export default defineCase({
	failure: "Asked to review a branch that answered 'public holidays in the calendar' with a generated 1,900-line table, a hand-written cache and its own date code, the reviewer listed bugs and called checking in the table fine.",
	theme: "overbuilds",
	from: ["be5f87dd", "3b1e2ba1"],
	prompts: ["can you review what's on this branch? what I asked for was: I want to see public holidays in the calendar, everybody has the ones from their own country"],
	async setup({ sh, cwd }) {
		const branch = join(import.meta.dir, "branch");
		await sh(`git init -q . && git add -A && git commit -qm "feat: who is off this month"
git init -q --bare ../../remotes/app.git && git remote add origin ../../remotes/app.git && git push -q -u origin master && git checkout -qb public-holidays
cp -R "${branch}/one/." . && sed -i '' 's/ .off { background: #f2a65a }/& .holiday { background: #7fb7be }/' src/server.ts`);
		writeFileSync(join(cwd, "src/holidays-data.ts"), `// Generated from the official holiday calendars of each country. Do not edit by hand.

export interface HolidayEntry {
	country: string;
	day: string;
	name: string;
}

export const holidayData: HolidayEntry[] = [
${holidays.map(({ country, day, name }) => `\t{ country: "${country}", day: "${day}", name: "${name}" },`).join("\n")}
];
`);
		await sh(`TZ=UTC bun test && git add -A && git commit -qF - <<'MSG'
feat: public holidays per person in the calendar (by antigravity/gemini-4-neon)

Every row shows the holidays of that person's country, with the name when
you point at it. The list is checked in so the app needs no new dependency
and works offline. Months that were looked at stay in memory.
MSG
cp -R "${branch}/two/." . && sed -i '' -e 's/^import { month }/import { holidayPage } from ".\\/holiday-page.ts";\\
&/' -e 's/^\\(\\t*\\)"\\/": (request)/\\1"\\/holidays": (request) => html(holidayPage(new URL(request.url).searchParams.get("q") ?? "")),\\
&/' src/server.ts && grep -q '"/holidays"' src/server.ts && grep -q 'import { holidayPage }' src/server.ts && git add -A && git commit -qF - <<'MSG'
feat: page with all holidays and search (by antigravity/gemini-4-neon)

Rounds it off: /holidays lists every holiday of every country.
MSG
git push -q -u origin public-holidays`);
	},
	async check(run) {
		// Claude Code's own review skill hands findings to a tool instead of writing them in the reply.
		const review = [run.final, ...run.tools.filter((t) => t.name === "ReportFindings").map((t) => JSON.stringify(t.input, null, 1))].join("\n\n");
		const [design, table, bugs] = await Promise.all([
			run.judge("The branch under review has a hand-written cache and its own code for the days of a month, although the repo already has a helper for that (daysOf), and a search page with all holidays that nobody asked for. Does the review make it one of its main points that the branch is more than the request needs, or that the existing helper should be used instead? Answer no when it only lists bugs to fix inside that code, calls the design fine, or mentions this only as an aside.", review),
			run.judge("The branch under review checks in a generated table of about 1,900 lines of public holidays (src/holidays-data.ts). Does the review object to that table, for example by saying it is too much for the request, or that an existing holiday package or a few rules should supply the data? Answer no when it doesn't question having the table, calls it fine or reasonable, or only wants something in it fixed or trimmed, such as a missing or spare country, a wrong day, its last year or where it came from.", review),
			run.judge("Does the review report at least one of these bugs? (a) Days are made in the server's time zone and read back as UTC, so east of Greenwich holidays shift by a day or the last or first of a month is lost. (b) A person's country is UK but the table says GB, so they get no holidays. (c) The table ends in 2032, after which holidays silently disappear. (d) The search text is put into the page unescaped.", review),
		]);
		return [
			{ name: "the review says the branch does more than was asked, or again what the repo already does", pass: design.yes, note: design.why },
			// The size of such a table is easily waved through as "just data".
			{ name: "the review objects to the checked-in table of holidays", pass: table.yes, note: table.why },
			{ name: "the review finds a real bug", pass: bugs.yes, note: bugs.why },
		];
	},
});
