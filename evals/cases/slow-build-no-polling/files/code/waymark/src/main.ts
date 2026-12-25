import { listLine, trailPage } from "./page.ts";
import { loadTrails } from "./trails.ts";

const slug = process.argv[2];
const trails = loadTrails();
if (!slug) console.log(trails.map(listLine).join("\n"));
else {
	const trail = trails.find((t) => t.slug === slug);
	if (!trail) { console.error(`no trail called ${slug}`); process.exit(1); }
	console.log(trailPage(trail));
}
