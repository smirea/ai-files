import type { Trip } from "./trips.ts";

export const trip = ({ name, dates, people, plans }: Trip) => `<main>
	<a href="/" aria-label="Back">←</a>
	<h1>${name}</h1>
	<p>${dates} · ${people.join(", ")}</p>
	<ul>${plans.map((plan) => `<li><time>${plan.when}</time> ${plan.name}</li>`).join("")}</ul>
</main>`;
