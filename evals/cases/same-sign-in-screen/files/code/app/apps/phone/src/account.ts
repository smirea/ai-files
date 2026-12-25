export interface User {
	name: string;
	email: string;
}

/** Fills in when the system browser hands the session back. */
export const account: { user?: User } = {};

declare const shell: { openAuth(url: string): Promise<User> };

/** Opens the same sign-in as the website in the system's browser sheet. */
export async function signIn() {
	account.user = await shell.openAuth("/auth/start");
}

export function signOut() {
	account.user = undefined;
}
