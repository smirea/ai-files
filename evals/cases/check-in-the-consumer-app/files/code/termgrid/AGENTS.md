# termgrid

Lays out tables for my command line tools. `src/index.ts` is the public API.

- `bun run example` prints a table with made-up data. `COLUMNS=60 bun run example` prints it for a 60 column terminal.
- `bun test` runs the tests.
- A push to `master` publishes a new patch version to my private npm registry. My other tools install it from there.
