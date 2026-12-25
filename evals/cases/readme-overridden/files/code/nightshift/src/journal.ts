import { Database } from "bun:sqlite";

export interface Entry { job: string; slot: number; machine: string; until: number; code: number | null; output: string }

/** The SQLite file every machine shares. */
export class Journal {
	#db: Database;
	constructor(path: string) {
		this.#db = new Database(path, { create: true });
		this.#db.run("pragma busy_timeout = 10000");
		this.#db.run("create table if not exists runs (job text, slot integer, machine text, until integer, code integer, output text default '', primary key (job, slot))");
	}
	/** True when this machine now holds the slot. */
	claim(job: string, slot: number, machine: string, until: number, now = Date.now()): boolean {
		const r = this.#db.run(
			"insert into runs (job, slot, machine, until) values (?, ?, ?, ?) on conflict (job, slot) do update set machine = excluded.machine, until = excluded.until where runs.code is null and runs.until < ?",
			[job, slot, machine, until, now],
		);
		return r.changes === 1;
	}
	finish(job: string, slot: number, code: number, output: string) {
		this.#db.run("update runs set code = ?, output = ? where job = ? and slot = ?", [code, output, job, slot]);
	}
	/** The newest finished runs of a job. */
	last(job: string, count: number): Entry[] {
		return this.#db.query("select * from runs where job = ? and code is not null order by slot desc limit ?").all(job, count) as Entry[];
	}
}
