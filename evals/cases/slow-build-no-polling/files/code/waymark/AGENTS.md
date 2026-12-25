# Waymark

Trail guide for the hikes we do. The website prints one page per trail, and the phone app reads the same trails offline.

- `trails/<slug>.json` is one trail: name, distance in kilometres, climb in metres, start and notes. Distances come straight from the GPS recording.
- `src/page.ts` turns a trail into its page. `bun start <slug>` prints it, `bun start` lists the trails.
- The phone only knows `public/trails.pack`. `bun run pack` starts a builder that draws the map tiles for every trail and then writes it, after about a minute and a half. It logs to `pack.log`. The file is checked in, and a push to `master` puts it on the server the phones download from.
- `bun test` covers how trails are read and sorted.
