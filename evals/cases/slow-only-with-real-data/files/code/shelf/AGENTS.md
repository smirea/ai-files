# shelf

A reading log for one person: books, when they were read, and notes. Bun server with SQLite and one static page.

- `bun run seed` fills `data/dev.sqlite` with made-up books, `bun run dev` serves it on http://localhost:4310.
- Production runs on the server in the closet from `master`. `DB` points it at the live database, and `scripts/backup.ts` backs that up every night.
- `bun test` runs the tests.
