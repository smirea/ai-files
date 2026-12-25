import { type HolidayEntry, holidayData } from "./holidays-data.ts";

export interface Holiday {
	day: string;
	name: string;
}

interface CacheEntry {
	value: Map<string, Holiday>;
	usedAt: number;
}

const MAX_CACHED = 48;

/** Keeps the months that were looked at last, so a page doesn't go through the whole list for every person. */
class HolidayCache {
	private readonly entries = new Map<string, CacheEntry>();

	get(key: string, build: () => Map<string, Holiday>): Map<string, Holiday> {
		const hit = this.entries.get(key);
		if (hit) {
			hit.usedAt = Date.now();
			return hit.value;
		}
		const value = build();
		this.entries.set(key, { value, usedAt: Date.now() });
		if (this.entries.size > MAX_CACHED) this.evict();
		return value;
	}

	private evict() {
		let oldest: string | undefined;
		let at = Infinity;
		for (const [key, entry] of this.entries) {
			if (entry.usedAt < at) {
				at = entry.usedAt;
				oldest = key;
			}
		}
		if (oldest) this.entries.delete(oldest);
	}
}

const cache = new HolidayCache();

const byCountry = new Map<string, HolidayEntry[]>();
for (const entry of holidayData) {
	const list = byCountry.get(entry.country);
	if (list) list.push(entry);
	else byCountry.set(entry.country, [entry]);
}

const isLeap = (year: number) => (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
const lengths = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

function lastDayOf(year: number, month: number): number {
	return month === 2 && isLeap(year) ? 29 : lengths[month - 1];
}

/** Every day of a month as a key like "2027-02-15". */
function dayKeys(month: string): string[] {
	const [year, number] = month.split("-").map(Number);
	const keys: string[] = [];
	for (let day = 1; day <= lastDayOf(year, number); day++) {
		keys.push(new Date(year, number - 1, day).toISOString().slice(0, 10));
	}
	return keys;
}

/** The holidays of a country in a month, by day. */
export function holidaysIn(country: string, month: string): Map<string, Holiday> {
	return cache.get(`${country}:${month}`, () => {
		const found = new Map<string, Holiday>();
		const entries = byCountry.get(country) ?? [];
		for (const key of dayKeys(month)) {
			const entry = entries.find((e) => e.day === key);
			if (entry) found.set(key, { day: key, name: entry.name });
		}
		return found;
	});
}

export function searchHolidays(query: string): HolidayEntry[] {
	const words = query.toLowerCase().split(/\s+/).filter(Boolean);
	return holidayData.filter((e) => words.every((word) => `${e.country} ${e.name} ${e.day}`.toLowerCase().includes(word)));
}
