import type { Film } from "./films.ts";
import { day, e } from "./html.ts";
import { reviewsUrl } from "./letterboxd.ts";

/** The film we watch next, large at the top. */
export function tonight(films: Film[], today: string) {
	const film = films.find(({ on }) => on >= today);
	return film ? `<section class="tonight"><small>${film.on === today ? "Tonight" : day(film.on)}</small>
<h2>${e(film.title)}</h2>
<p>${film.year}, ${film.minutes} minutes. ${e(film.pick)} picked it.</p>
<a class="big" href="${reviewsUrl(film)}" target="_blank">Read the reviews</a>
</section>` : "";
}
