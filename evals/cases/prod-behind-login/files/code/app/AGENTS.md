# huddle

A small group chat for a few friends, live at https://huddle.example.com. Sign-in goes through https://auth.example.com.

- `src/render.ts` turns a chat into its page, `src/server.ts` serves it.
- `bun run dev` serves the chats in `data/chats.json` on port 4300, signed in as a sample member. `bun run render <chat>` prints one chat's page.
- `bun test` runs the tests.
- Running it in production: `docs/ops.md`.
