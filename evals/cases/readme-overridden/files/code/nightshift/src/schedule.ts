export interface Job {
	name: string;
	/** "03:00" for daily, "sun 04:30" for weekly, "every 15m". */
	at: string;
	command: string;
	/** Machines allowed to run it. Any machine when left out. */
	on?: string[];
	timeoutMinutes?: number;
}

const days = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

/** The latest moment at or before `now` when the job was due. */
export function latestSlot(at: string, now: Date): Date {
	const every = at.match(/^every (\d+)m$/);
	if (every) {
		const step = Number(every[1]) * 60_000;
		return new Date(Math.floor(now.getTime() / step) * step);
	}
	const match = at.match(/^(?:(\w{3}) )?(\d\d):(\d\d)$/);
	if (!match || (match[1] && !days.includes(match[1]))) throw new Error(`Can't read the schedule "${at}"`);
	const slot = new Date(now);
	slot.setHours(Number(match[2]), Number(match[3]), 0, 0);
	if (slot > now) slot.setDate(slot.getDate() - 1);
	if (match[1]) while (days[slot.getDay()] !== match[1]) slot.setDate(slot.getDate() - 1);
	return slot;
}
