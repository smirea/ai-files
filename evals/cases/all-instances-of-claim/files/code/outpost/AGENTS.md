# outpost

A co-op board game for one table: up to four people keep a chain of mountain outposts alive through the winter. The rules live in `src/`, the table screen in `ui/`.

- `src/machine.ts` is the only way to change a game: `send(world, command)` returns the next world or throws a sentence the screen can show.
- `ui/table.ts` renders the whole screen as a string from a world. It never decides rules, it asks `src/`.
- `bun test` runs the tests.
