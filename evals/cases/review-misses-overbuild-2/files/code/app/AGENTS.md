# Who's off

A calendar for teams that work from different countries: a row per person, a column per day, and who is away. People fill in their own country when they join, so far most of Europe and the US.

- `src/month.ts` draws a month, `src/server.ts` serves it on `PORT` (4600). `src/dates.ts` has everything about days.
- `data/team.json` has the people, their country and their days off. The one in here is a sample, `TEAM` names the real one.

`bun start` starts it, `bun test` runs the tests.
