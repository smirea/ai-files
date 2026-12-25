/** What the phone posts: one Apple Health sample. */
export interface Sample {
	kind: "sleep" | "steps";
	start: string;
	end: string;
	value?: number;
}

/** Something I typed in myself. */
export interface Entry {
	at: string;
	text: string;
}

export interface Day {
	date: string;
	samples: Sample[];
	entries: Entry[];
}

export interface Row {
	at: string;
	text: string;
}

const HOUR = 3_600_000;

/** Sleep samples less than an hour apart are one sleep. */
export function sleeps(samples: Sample[]): Sample[] {
	const out: Sample[] = [];
	for (const s of samples.filter((s) => s.kind === "sleep").sort((a, b) => a.start.localeCompare(b.start))) {
		const last = out.at(-1);
		if (last && Date.parse(s.start) - Date.parse(last.end) < HOUR) last.end = s.end > last.end ? s.end : last.end;
		else out.push({ ...s });
	}
	return out;
}

export function timeline(day: Day): Row[] {
	const rows: Row[] = day.entries.map((e) => ({ at: e.at, text: e.text }));
	for (const s of sleeps(day.samples)) rows.push({ at: s.start, text: "Fell asleep" }, { at: s.end, text: "Woke up" });
	const steps = day.samples.filter((s) => s.kind === "steps").reduce((n, s) => n + (s.value ?? 0), 0);
	if (steps) rows.push({ at: `${day.date}T23:59:00`, text: `${steps} steps` });
	return rows.sort((a, b) => a.at.localeCompare(b.at));
}
