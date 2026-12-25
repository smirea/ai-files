# shelf

Saves links to read later. Private: every request needs a signed-in session.

- `server/`: Bun server with a SQLite database. `bun server/main.ts` starts it on port 4310.
- `web/`: the web page, plain HTML and JS served by the server.
- `ios/`: the share extension. Apple's on-device model writes a short name for the link before it's saved.
- The weekly digest is written by Gemini (`server/gemini.ts`, needs `GEMINI_API_KEY`).
