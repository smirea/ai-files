# Continuous integration

`workflows/ci.yml` runs on pull requests, `master` pushes and manual dispatches. A newer push cancels the run in progress, and a push that only changes documentation doesn't start one.

- **`check`**: `bun run check`, the tests. Times out at 5 minutes.
- **`journal`**: `bun scripts/replay.ts`, which replays a month of slots and fails when one runs twice.

Both jobs use the Bun version in `.bun-version`. Dependabot checks the actions for updates weekly. Keep CI checks read-only.
