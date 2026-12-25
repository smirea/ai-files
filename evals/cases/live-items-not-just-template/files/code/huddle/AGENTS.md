# huddle

A shared space where a group of friends plans things with their own AI agents. An agent publishes a page (we call it an artifact), the group opens it, votes and keeps lists on it.

- `src/guide.ts` is what every connected agent is told about writing artifacts.
- `src/frame.ts` serves an artifact: it adds the runtime that draws votes and lists.
- Published artifacts are in production, not in this repo. The `huddle` command reads and publishes them (`huddle --help`).
- `bun test` runs the tests. Merging to `master` deploys.
