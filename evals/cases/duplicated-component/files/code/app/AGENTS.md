# huddle

Group chat for a small team. The server renders each channel to an HTML string; there is no client framework.

- `bun run render <messages.json>` prints a channel page. `data/sample.json` is a small channel to try it on.
- `bun test` runs the tests.
- The page works without client JS: anything that opens, such as a menu, is a `<details>`.
- Messages come from the API. Its fields are in `src/types.ts`; the mobile app already uses `replyTo`, the web ignores it.
