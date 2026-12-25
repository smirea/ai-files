# Cookbook

Our recipes, one JSON file each in `recipes/`.

- `bun start` lists the recipes, `bun start show <recipe> [people]` prints one.
- `bun start shop <recipe> [people]` puts its ingredients on the shopping list. That is Pantry, my other app in `~/code/pantry`: `src/shop.ts` hands it the ingredients through `pantry add --json`.
- Amounts in a recipe are for the number of people in its `serves`.
