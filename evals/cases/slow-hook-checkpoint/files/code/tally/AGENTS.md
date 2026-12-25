# Tally

Scores of our game nights. The website shows the ranking and every result.

- `data/results.json` holds one entry per game played: the day, the game and everyone's points.
- `src/ranking.ts` adds the points up. Results count for a year, then they drop out of the ranking.
- `bun start` prints the ranking, `bun start results` prints every result.
- `migrations/` is the schema of the server's database. `backup/latest.sql` is a dump to try migrations on.
- `.githooks/pre-commit` replays the migrations on that dump and runs `bun test`. It takes about 40 seconds.
- Points can be negative.
