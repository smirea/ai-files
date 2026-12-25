# Hedgerow

A phone page for people who walk the same round every week and note the birds they see. It works without a signal: the notes wait on the phone until there is one.

- `src/round.ts`: a round is a list of spots. At each spot you count what you see for five minutes.
- `src/compare.ts`: this week next to the same week in other years.
- `bun run src/compare.ts` prints the comparison for `data/rounds.json`.
