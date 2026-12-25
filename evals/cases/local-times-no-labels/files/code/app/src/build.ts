import { itinerary } from "./itinerary.ts";
import { trip } from "./trip.ts";

const css = await Bun.file(new URL("style.css", import.meta.url)).text();
await Bun.write(new URL("../dist/index.html", import.meta.url).pathname, `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<title>${trip.name}</title>
<style>${css}</style>
${itinerary(trip)}
</html>
`);
