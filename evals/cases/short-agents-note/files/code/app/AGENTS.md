# Tripboard

Trip cards for a few friends who travel together. An agent writes a card as an HTML file in `cards/`, and everyone sees it at `/c/<file name>`.

- `src/server.ts` serves the cards, `src/render.ts` fills in our own tags, `public/card.css` styles them.
- `bun run dev` starts it on port 3000, `bun test` runs the tests.

## Writing a card

- Start with an `<h1>`, then one `<section>` per part of the day. No page shell, no styles, no scripts.
- `<trip-map lat="17.0610" lng="-96.7253" label="Zócalo"></trip-map>` shows a place on a map. One place per map.
- Prices as `<b class="price">120 MXN</b>`.
