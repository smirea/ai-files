# trips

A private app for a few friends who travel together, mostly read on a phone.

- `data/trip.json`: the trip.
- `src/pages/<name>.ts`: one page each. The default export takes the trip and returns its title and HTML as strings, no framework.
- `src/style.css`: shared by all pages.
- `bun run build` writes `dist/<name>.html` for every page.
