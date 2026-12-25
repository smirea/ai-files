# Spots

A map of places to eat and drink in town, for Stefan and a few friends. Private, behind a login.

- `bun run start` serves it on `PORT` (default 4180). Pages are rendered on the server, there is no client framework.
- `src/map.ts` draws the map from Mapleaf street data with a pin per spot. `src/card.ts` is what opens when you tap a pin (`/?spot=<id>`).
- `data/spots.json` is our own list: who added a spot and why.
- `bun run sync` runs every night and writes what [Forkful](docs/forkful-api.md) knows about each spot to `data/forkful/<id>.json`, and its first photo to `data/photos/<id>.jpg`. The search box uses it to find spots by cuisine.
