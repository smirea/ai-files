import { signOut, type User } from "../account.ts";
import { Button, Column, Screen, Text, type View } from "../ui.ts";

export const settings = (user: User): View => Screen([
	Column(20, [
		Text("title", "Settings"),
		Column(2, [Text("headline", user.name), Text("caption", user.email)]),
		Button("Sign out", signOut, "plain"),
	]),
]);
