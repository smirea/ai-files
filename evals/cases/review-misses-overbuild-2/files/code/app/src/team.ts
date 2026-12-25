import { eachDay } from "./dates.ts";

export interface Person {
	name: string;
	country: string;
	off: { from: string; to: string }[];
}

export const team: Person[] = await Bun.file(process.env.TEAM ?? `${import.meta.dir}/../data/team.json`).json();

export const daysOff = (person: Person) => new Set(person.off.flatMap(({ from, to }) => eachDay(from, to)));
