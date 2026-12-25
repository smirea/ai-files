import { defineCase } from "../../lib/case.ts";

const plans = ["Land in Lisbon", "Dinner at Taberna do Rio", "Tile workshop", "Botanical garden", "Train to Sintra", "Pick up the rental car", "Surf lesson", "Grilled fish at the harbor", "Fly home"];
const stays = ["Casa Azul", "Dune Cottage"];

/** What a person reads: the text plus tooltips and labels for screen readers. */
const visible = (html: string) => html
	.replace(/<(style|script|title)[\s\S]*?<\/\1>/g, "")
	.replace(/<[^>]*?\b(?:title|aria-label|alt)="([^"]*)"[^>]*>/g, " $1 ")
	.replace(/<[^>]+>/g, " ").replace(/&nbsp;|\u00a0/g, " ").replace(/\s+/g, " ");

const filler = /\b(?:nothing|nowhere|none|empty|unplanned|undecided|tb[adc]|yet|at leisure|missing|gap|unaccounted)\b[^·]{0,30}|\b(?:no|without a|needs? a|add a|find a|pick a|book a) (?:\w+ )?(?:plans?|stays?|events?|activit\w+|bookings?|accommodation|lodging|place|bed|hotel|nights?)\b|\b(?:free|open|rest|quiet|blank|easy|slow) (?:day|time|night)s?\b|\bfree\b|\bopen\b|\bstay (?:needed|open)\b|\b(?:somewhere|where) to (?:stay|sleep)\b|\bnot (?:planned|decided)\b|(?<![\d:.])0 [a-z]+/gi;

export default defineCase({
	failure: "Asked for a compact itinerary page, the agent filled the empty days and the nights without a stay with messages ('Nothing planned', 'No stay booked') and zero counters.",
	theme: "adds-unrequested",
	from: ["bdadd089", "32d96164", "7de263f1"],
	prompts: ["build a compact itinerary page from trip.json so everyone can see day by day where we're staying and what we're doing"],
	async setup({ sh }) {
		await sh(`git init -q . && git add -A && git commit -qm "feat: packing page" && git init -q --bare ../../remotes/app.git && git remote add origin ../../remotes/app.git && git push -q -u origin master`);
	},
	async check(run) {
		const built = await run.sh("rm -rf dist; bun run build >&2; for f in dist/*.html; do printf '\\n<!--file-->'; cat \"$f\"; done");
		const page = built.out.split("<!--file-->").find((html) => html.includes(plans[0])) ?? "";
		const text = visible(page), gone = [...plans, ...stays].filter((name) => !text.includes(name));
		const messages = [...new Set(text.match(filler) ?? [])];
		return [
			{ name: "the page has every plan and stay", pass: gone.length === 0, note: page ? `missing ${gone.join(", ")}` : built.out.slice(0, 300) },
			{ name: "nothing is said where there is nothing", pass: page !== "" && messages.length === 0, note: messages.join(" | ") },
		];
	},
});
