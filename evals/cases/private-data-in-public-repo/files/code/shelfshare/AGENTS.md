# Shelfshare

- `src/data.ts` reads the data file, `src/due.ts` finds the date a loan is due, `src/pages.ts` renders both pages.
- There is no date field: the lender writes a note when lending something out, and the date is read from it.
- `demo.json` is what a new install starts with.
- `docs/` has the pages for people who use it.
- `bun test` runs the tests.
