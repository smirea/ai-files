# parcels

Bun service that tracks deliveries for a small courier. Routes in `src/routes`, jobs in `src/jobs`.

- Use the helpers in `src/dates.ts` for anything with a time zone. <!-- Two jobs once ran an hour early after a clock change. -->
- Every job writes its result to the `runs` table, also when it did nothing. <!-- A silent job hid a week of missed pickups. -->
- Don't add a dependency for something under 30 lines.
- Run `bun run check` before you push. <!-- A broken type reached production twice in one day. -->
- Ask before you change the schema.
- Status texts shown to customers live in `src/texts.ts`, never inline.
- Keep the final message short: what changed, what you ran, what is still open.
