# Chores

Keeps track of who does what around the house. A Bun server holds the list, everything else talks to its API.

- `src/server.ts` is the API, `src/store.ts` reads and writes `data/chores.json`.
- `src/env.ts` has the settings. They live in `.env.local`, which is not committed.
- `scripts/chores` is the command line for the API, used by us and by agents: `list`, `add`, `done`.

`bun run dev` starts the server.
