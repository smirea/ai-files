import type { Trail } from "./trails.ts";

export function trailPage(trail: Trail): string {
	return [
		trail.name,
		"=".repeat(trail.name.length),
		"",
		`${trail.km} km · ${trail.climb} m up`,
		`Start: ${trail.start}`,
		"",
		trail.notes,
	].join("\n").trimEnd();
}

export const listLine = (trail: Trail) => `${trail.slug.padEnd(14)} ${trail.name}`;
