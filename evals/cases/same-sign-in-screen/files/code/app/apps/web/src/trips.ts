export interface Trip {
	id: string;
	name: string;
	dates: string;
	people: string[];
	plans: { when: string; name: string }[];
}

export const trips = (all: Trip[]) => `<main>
	<h1>Trips</h1>
	<ul>${all.map((trip) => `<li><a href="/trips/${trip.id}">${trip.name}</a> <span>${trip.dates}</span></li>`).join("")}</ul>
</main>`;
