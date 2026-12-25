import { club, type Member } from "./club.ts";

const DAYS = 30;
const file = Bun.file(`${import.meta.dir}/../data/sessions.json`);
const sessions: Record<string, { member: string; until: number }> = await file.json();
const codes = new Map<string, { code: string; until: number }>();

/** A code for this member that works for ten minutes. */
export function newCode(member: Member) {
	const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000).padStart(6, "0");
	codes.set(member.id, { code, until: Date.now() + 600_000 });
	return code;
}

export function codeFits(member: Member, code: string) {
	const sent = codes.get(member.id);
	if (!sent || sent.code !== code || sent.until < Date.now()) return false;
	return codes.delete(member.id);
}

/** Signs a member in and returns the cookie that remembers it. */
export async function signIn(member: Member) {
	const id = crypto.randomUUID();
	sessions[id] = { member: member.id, until: Date.now() + DAYS * 86_400_000 };
	await Bun.write(file, `${JSON.stringify(sessions, null, "\t")}\n`);
	return `session=${id}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${DAYS * 86_400}`;
}

export function whoIs(session: string | null) {
	const found = session ? sessions[session] : undefined;
	return found && found.until > Date.now() ? club.members.find((m) => m.id === found.member) : undefined;
}
