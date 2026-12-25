import { join } from "node:path";
import { page } from "./page.ts";

const root = join(import.meta.dir, "..");
const client = await Bun.build({ entrypoints: [join(import.meta.dir, "client.ts")], target: "browser" });
const css = await Bun.file(join(import.meta.dir, "style.css")).text();
await Bun.write(join(root, "dist/index.html"), page(await Bun.file(join(root, "data/channel.json")).json(), css, await client.outputs[0].text()));
