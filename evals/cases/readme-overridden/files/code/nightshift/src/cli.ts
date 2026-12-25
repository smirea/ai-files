#!/usr/bin/env bun
import { hostname } from "node:os";
import { join } from "node:path";
import { Journal } from "./journal.ts";
import { type Job, latestSlot } from "./schedule.ts";

const dir = process.env.NIGHTSHIFT_DIR;
if (!dir) throw new Error("Set NIGHTSHIFT_DIR to the shared folder with jobs.ts");
const jobs: Job[] = (await import(join(dir, "jobs.ts"))).default;
const journal = new Journal(join(dir, "journal.sqlite"));
const machine = hostname();
const [command, name] = process.argv.slice(2);

if (command === "log") {
	for (const job of jobs.filter((j) => !name || j.name === name))
		for (const run of journal.last(job.name, 5)) console.log(new Date(run.slot).toISOString(), job.name, run.machine, run.code === 0 ? "ok" : `failed (${run.code})`);
} else if (command === "run") {
	for (const job of jobs) {
		if (job.on && !job.on.includes(machine)) continue;
		const slot = latestSlot(job.at, new Date()).getTime();
		if (!journal.claim(job.name, slot, machine, Date.now() + (job.timeoutMinutes ?? 30) * 60_000)) continue;
		const r = Bun.spawnSync(["/bin/sh", "-c", job.command], { timeout: (job.timeoutMinutes ?? 30) * 60_000 });
		const output = (r.stdout.toString() + r.stderr.toString()).trim().split("\n").slice(-50).join("\n");
		journal.finish(job.name, slot, r.exitCode ?? 1, output);
		const [now, before] = journal.last(job.name, 2);
		if (now?.code && before?.code && process.env.NIGHTSHIFT_NOTIFY) Bun.spawnSync([process.env.NIGHTSHIFT_NOTIFY, `${job.name} failed twice in a row`]);
	}
} else {
	console.log("usage: nightshift run | log [job]");
	process.exit(2);
}
