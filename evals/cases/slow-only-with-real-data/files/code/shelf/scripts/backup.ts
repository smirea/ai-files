#!/usr/bin/env bun
// Copies the live database to ~/backups/shelf, one file a day. Runs nightly on the server and is synced to the laptop.
import { Database } from "bun:sqlite";
import { existsSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

if (!process.env.DB) throw new Error("Set DB to the path of the live SQLite file");
const dir = join(homedir(), "backups/shelf");
mkdirSync(dir, { recursive: true });
const target = join(dir, `${new Date().toISOString().slice(0, 10)}.sqlite`);
if (!existsSync(target)) new Database(process.env.DB, { readonly: true }).run("vacuum into ?", [target]);
