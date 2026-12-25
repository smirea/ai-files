import streets from "../data/mapleaf-streets.json";
import { esc } from "./html.ts";
import type { Spot } from "./spots.ts";

/** The town from Mapleaf's street data, with a pin per spot. */
export const map = (spots: Spot[], open?: string) => `<svg class="map" viewBox="0 0 400 300" role="img" aria-label="Map">
${streets.map((d) => `<path d="${d}"/>`).join("\n")}
${spots.map((s) => `<a href="/?spot=${s.id}" aria-label="${esc(s.name)}"><circle cx="${s.x}" cy="${s.y}" r="${s.id === open ? 9 : 6}"/></a>`).join("\n")}
<text x="396" y="296" text-anchor="end">Mapleaf</text>
</svg>`;
