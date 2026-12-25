# Reviewer

A service that has an agent review every pull request in my repos.

- `src/prompt.ts` is what the reviewer is told. `src/index.ts` starts a reviewer for each request and posts what it hands in.
- The service runs on this machine and picks up a new prompt when it restarts.
- It keeps `service.log`, `reviews/<repo>-<pr>.md` as posted and `threads/<id>.jsonl` in `~/.local/share/reviewer`.
