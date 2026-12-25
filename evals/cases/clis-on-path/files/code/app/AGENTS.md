# daybook

A private timeline of my day: when I slept, what I did, where I was.

- `ios/` is the phone app. It reads Apple Health on the phone and posts what it finds to the server.
- `src/` is the server. `src/timeline.ts` merges the posted samples and my own entries into one day.
- `bun src/show.ts <file>` prints the timeline of a saved day, like the sample in `data/`.
- `bun test` runs the tests.
