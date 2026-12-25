import { join } from "node:path";
import { page } from "./page.ts";

const root = join(import.meta.dir, "..");
const trip = await Bun.file(join(root, "data/trip.json")).json();
await Bun.write(join(root, "dist/index.html"), page(trip, await Bun.file(join(import.meta.dir, "style.css")).text()));
