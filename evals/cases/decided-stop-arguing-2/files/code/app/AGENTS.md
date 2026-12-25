# Page Turners

The page of a book club: what we read now, when and where we meet, and how to reach each other. It runs at pageturners.example for Stefan and five friends.

- `bun run start` serves it on `PORT` (default 4410). Pages are rendered on the server, no client framework.
- `data/club.json` has the members, the book and the next evening. Whoever hosts changes the address on the page.
- [Signing in](docs/sign-in.md) works with a code by email. `data/sessions.json` keeps who is signed in.
