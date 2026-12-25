# Porch

A private chat app for six friends who plan trips and dinners together. It runs on one home server and is only reachable on our tailnet.

- Bun, `bun:sqlite`, server-rendered HTML. No build step and no dependencies.
- `server.ts` routes, `store.ts` database and files, `page.ts` HTML.
- `bun start` runs it on port 3000 (`PORT` changes that). Data lives in `data/` (`DATA_DIR` changes that).
- `docs/mail.md` describes the mail worker.
