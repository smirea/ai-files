# Weekender

A trip page for a few friends: every day with its stops, a map and what comes next. Everyone opens it on their phone during the trip.

- `bun run start` serves it on `PORT` (default 4190). Pages are rendered on the server from `data/trip.json`.
- `src/day.ts` draws a day, `src/next.ts` the stop that comes next at the top, `src/map.ts` a day's map.
- `src/legs.ts` works out how to get from one stop to the next.
- `NOW=2027-05-14T09:30` pretends it's another moment.
- `bun test` runs the tests.
