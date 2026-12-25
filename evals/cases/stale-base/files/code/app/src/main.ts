import { itinerary } from "./itinerary.ts";

const file = process.argv[2] ?? new URL("../data/trip.json", import.meta.url).pathname;
console.log(itinerary(await Bun.file(file).json()));
