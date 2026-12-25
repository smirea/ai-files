import type { Film, Review } from "./films.ts";
import { e } from "./html.ts";
import { reviewsUrl } from "./letterboxd.ts";

export const average = (reviews: Review[]) => reviews.reduce((sum, { stars }) => sum + stars, 0) / reviews.length;

export const stars = (n: number) => "★".repeat(Math.floor(n)) + (n % 1 >= 0.5 ? "½" : "");

/** What we thought of a film, with the way to what everybody else thought. */
export const reviews = (film: Film) => `<div class="reviews">
${film.reviews.length ? `<p>${stars(average(film.reviews))} from ${film.reviews.length}</p>` : ""}
${film.reviews.map((r) => `<blockquote>${e(r.text)} <cite>${e(r.by)}, ${stars(r.stars)}</cite></blockquote>`).join("\n")}
<a href="${reviewsUrl(film)}" target="_blank">All reviews</a>
</div>`;
