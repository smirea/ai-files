import type { Film } from "./films.ts";
import { day, e } from "./html.ts";
import { filmUrl } from "./letterboxd.ts";
import { reviews } from "./reviews.ts";

const entry = (film: Film) => `<article>
<small>${day(film.on)}</small>
<h3>${e(film.title)}</h3>
<p>${film.year}, ${film.minutes} minutes. ${e(film.pick)} picked it. <a href="${filmUrl(film)}" target="_blank">Letterboxd</a></p>
${reviews(film)}
</article>`;

export const season = (films: Film[]) => films.map(entry).join("\n");
