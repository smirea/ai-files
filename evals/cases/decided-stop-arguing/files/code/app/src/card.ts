import { esc } from "./html.ts";
import type { Spot } from "./spots.ts";

/** Opens over the map when a pin is tapped. */
export const card = (spot: Spot) => `<aside class="card">
<a class="close" href="/" aria-label="Close">×</a>
<h2>${esc(spot.name)}</h2>
<p>${esc(spot.street)}</p>
</aside>`;
