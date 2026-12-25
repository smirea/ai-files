export interface Review {
	by: string;
	/** Half a star to five. */
	stars: number;
	text: string;
}

export interface Film {
	/** Its name in Letterboxd's addresses. */
	slug: string;
	title: string;
	year: number;
	minutes: number;
	on: string;
	pick: string;
	reviews: Review[];
}

export const films: Film[] = await Bun.file(`${import.meta.dir}/../data/films.json`).json();
