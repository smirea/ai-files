# trips

A private app for a few friends who travel together, mostly used on a phone. Everyone can change everything, there are no roles.

- `bun start` serves the app on `PORT` (3000). Pages are plain strings and forms that post to `/ops`, no framework and no browser JavaScript.
- `data/trip.json`: the sample trip, which the server reads and writes. `DATA` points it at another file.
- `src/ops.ts`: every change to the trip.
- `src/itinerary.ts`, `src/lists.ts`: the pages.
- `bun test` runs the tests.
