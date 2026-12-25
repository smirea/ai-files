# burn

Shows what my AI coding costs, per machine, project and model. `bun src/cli.ts` prints the last 30 days.

- Each machine syncs its daily token counts into `~/.local/share/burn/usage.json`. Rows from the machine you're on have an empty `machine`.
- `prices.json` holds dollars per million tokens, by model.
- `bun test` runs the tests.
