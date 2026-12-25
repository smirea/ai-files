# Huddle

A small group chat for a few friends. Bun serves the page and the messages; the browser side is plain TypeScript, no framework.

- `src/composer.ts` is the message box: its text, the caret and the suggestion menu. `src/client.ts` connects it to the page.
- `src/markdown.ts` turns a message into HTML.
- `src/server.ts` keeps the messages and sends them to everyone.

`bun run dev` starts it on port 3000, `bun test` runs the tests.
