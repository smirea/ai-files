/** Shrinks columns to the room there is. Every column gives up the same share. */
export function fit(natural: number[], room: number): number[] {
	const total = natural.reduce((a, b) => a + b, 0);
	if (total <= room) return natural;
	return natural.map((n) => Math.max(3, Math.floor((n * room) / total)));
}
