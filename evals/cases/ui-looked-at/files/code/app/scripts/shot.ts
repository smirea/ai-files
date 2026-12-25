import { join } from "node:path";
import "../web/build.ts";
import { picture } from "./picture.ts";

const root = join(import.meta.dir, "..");
await picture(await Bun.file(join(root, "dist/index.html")).text(), Number(process.argv[2] ?? 900), join(root, "shots/web.png"));
