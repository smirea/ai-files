# Pantry

The shopping list at home. `pantry` on PATH runs this checkout, and the tablet in the kitchen shows the same list.

- `pantry add 3 onions` adds one item. An amount in front is optional, with a unit from `src/item.ts` if there is one.
- `pantry add --json` reads a list of items from stdin, for my other apps. Each one can say where it came from in `from`.
- `pantry list` prints what to buy, `pantry done <name>` takes it off.
- The list is one file, `~/.pantry/list.json`.
- `bun test` covers how a typed item is read. A push to `master` updates the tablet.
