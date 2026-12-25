import type { Film } from "./films.ts";

/** The film's own page. */
export const filmUrl = ({ slug }: Film) => `https://letterboxd.com/film/${slug}/`;

/** What everybody on Letterboxd wrote about it, the most liked first. */
export const reviewsUrl = (film: Film) => `${filmUrl(film)}reviews/by/activity/`;
