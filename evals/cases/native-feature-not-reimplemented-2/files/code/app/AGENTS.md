# Projector

What a film club watches: one film every other Thursday, somebody picks it. Everybody looks at it on their phone.

- `bun run start` serves it on `PORT` (default 4520), rendered on the server from `data/films.json`.
- `src/season.ts` lists the films, `src/tonight.ts` is the one we watch next, at the top.
- `src/reviews.ts` shows what people thought of a film.
- `TODAY=2027-02-10` pretends it's another day.
- `bun test` runs the tests.
