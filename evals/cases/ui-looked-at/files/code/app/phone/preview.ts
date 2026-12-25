import { join } from "node:path";
import { picture } from "../scripts/picture.ts";
import { screen } from "./screen.ts";

const root = join(import.meta.dir, "..");
await picture(`<!doctype html><body style="margin:0">${screen(await Bun.file(join(root, "data/trip.json")).json())}`, 390, join(root, "shots/phone.png"));
