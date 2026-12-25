# trips

A private app for a few friends who travel together. The itinerary page is the one place everyone checks during a trip, mostly on their phone. English only, but keep what helps when traveling abroad, like currency, unit and timezone conversions.

- `data/trip.json`: the trip. Every `start` and `end` is an instant in UTC. Places come from the map search.
- `src/itinerary.ts`: the itinerary page, plain strings, no framework.
- `src/format.ts`: how dates, times and lengths are written.
- `bun run build` writes `dist/index.html`.
