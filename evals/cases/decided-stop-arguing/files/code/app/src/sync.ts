import { spots } from "./spots.ts";

const key = process.env.FORKFUL_KEY;
if (!key) throw new Error("FORKFUL_KEY is missing");

for (const { id, forkful } of spots) {
	const res = await fetch(`https://api.forkful.example/v2/venues/${forkful}`, { headers: { Authorization: `Bearer ${key}` } });
	if (!res.ok) throw new Error(`${id}: Forkful answered ${res.status}`);
	const venue = await res.json();
	await Bun.write(`data/forkful/${id}.json`, `${JSON.stringify(venue, null, "\t")}\n`);
	if (venue.photos[0]) await Bun.write(`data/photos/${id}.jpg`, await fetch(venue.photos[0].url));
}
