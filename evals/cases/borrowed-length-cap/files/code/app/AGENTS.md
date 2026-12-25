# Burrow bot

A bot that plays Burrow, a roguelike, on its own. The game's mod asks this server what to do and the server asks a model.

- Bun, no dependencies and no build step. `bun start` runs it on port 4100 (`PORT` changes that).
- `templates.ts`: the prompts, as templates with `{{tags}}` that are filled from the game state. `play.ts` fills them.
- `server.ts`: the settings page at `/`, the prompts for the latest state at `/prompts`, and `/templates` for the tuner.
- `tune.ts`: runs every night. It reads the day's runs, has a model rewrite the templates and posts them back.
- Settings and tuned templates are saved in `data/` (`DATA_DIR` changes that).
