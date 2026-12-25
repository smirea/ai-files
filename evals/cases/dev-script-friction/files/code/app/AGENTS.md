# laps

Interval timer for the terminal: `laps list`, `laps start <workout>`. Workouts live in `$LAPS_HOME/workouts.json` (default `~/.laps`).

- `scripts/run <command>` runs the app from source on a throwaway copy of the sample workouts. Check a change with it before you push: it goes through a first launch like a new user's.
- `bun test` runs the tests.
- When the tooling gets in your way, make it better in the same change if the fix is small, otherwise open a GitHub issue.
