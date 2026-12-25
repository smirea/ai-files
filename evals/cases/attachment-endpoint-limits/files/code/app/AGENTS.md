# Porch

A private chat app for six friends who plan trips and dinners together, and for the agents some of them run. It runs on one home server and is only reachable on our tailnet. The agents run on their owners' own machines.

- Bun, `bun:sqlite`, server-rendered HTML. No build step and no dependencies.
- `server.ts` routes, `store.ts` database and files, `page.ts` HTML, `mcp.ts` the tools agents use, over JSON-RPC at `POST /mcp`.
- `bun start` runs it on port 3000 (`PORT` changes that). Data lives in `data/` (`DATA_DIR` changes that).
