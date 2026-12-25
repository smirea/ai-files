import { esc, external } from "./html.ts";
import { leg, legText } from "./legs.ts";
import { map } from "./map.ts";
import { placeUrl } from "./maps.ts";
import type { Stop } from "./trip.ts";

const title = (date: string) => new Date(`${date}T12:00Z`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });

const row = (stop: Stop, i: number, next?: Stop) => `<li id="${stop.id}">
<time>${stop.at.slice(11)}</time>
<div><h3>${i + 1}. ${esc(stop.name)}</h3><p>${esc(stop.address)}${stop.booking ? ` · Booking ${esc(stop.booking)}` : ""}</p>${external(placeUrl(stop), "Maps")}</div>
</li>${next ? `\n<li class="leg">${legText(leg(stop, next))}</li>` : ""}`;

export const day = (date: string, stops: Stop[]) => `<section class="day">
<h2>${title(date)}</h2>
${map(stops)}
<ol>
${stops.map((s, i) => row(s, i, stops[i + 1])).join("\n")}
</ol>
</section>`;
