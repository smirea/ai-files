#!/usr/bin/env bun
import { type Line, summarize } from "./summary.ts";
import { loadUsage } from "./usage.ts";

const DAYS = 30;

const dollars = (n: number) => `$${n.toFixed(2)}`;
const tokens = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : `${Math.round(n / 1e3)}k`);

function section(title: string, lines: Line[]) {
	console.log(`\n${title}`);
	for (const l of lines) console.log(`  ${l.name.padEnd(20)} ${(l.cost === null ? "—" : dollars(l.cost)).padStart(10)} ${tokens(l.tokens).padStart(9)}`);
}

const summary = summarize(await loadUsage(DAYS));
console.log(`Last ${DAYS} days: ${dollars(summary.cost)}${summary.hasUnpriced ? "+" : ""}`);
section("Machines", summary.machines);
section("Projects", summary.projects);
section("Models", summary.models);
