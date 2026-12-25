import { club, save } from "./club.ts";
import { send } from "./mail.ts";
import { clubPage, codePage, emailPage } from "./pages.ts";
import { codeFits, newCode, signIn, whoIs } from "./session.ts";

const html = (body: string) => new Response(body, { headers: { "Content-Type": "text/html; charset=utf-8" } });
const home = (headers: Record<string, string> = {}) => new Response(null, { status: 303, headers: { Location: "/", ...headers } });
const byEmail = (email: unknown) => club.members.find((m) => m.email === String(email).trim().toLowerCase());

const server = Bun.serve({
	port: Number(process.env.PORT ?? 4410),
	routes: {
		"/": (request) => {
			const me = whoIs(request.cookies.get("session"));
			return html(me ? clubPage(club, me) : emailPage());
		},
		"/sign-in": {
			POST: async (request) => {
				const email = String((await request.formData()).get("email")), member = byEmail(email);
				if (!member) return html(emailPage("That address isn't in the club."));
				await send(member.email, "Your code", `${newCode(member)} is your code for Page Turners.`);
				return html(codePage(email));
			},
		},
		"/code": {
			POST: async (request) => {
				const form = await request.formData(), email = String(form.get("email")), member = byEmail(email);
				if (!member || !codeFits(member, String(form.get("code")).trim())) return html(codePage(email, "That code doesn't work."));
				return home({ "Set-Cookie": await signIn(member) });
			},
		},
		"/address": {
			POST: async (request) => {
				if (!whoIs(request.cookies.get("session"))) return home();
				club.evening.address = String((await request.formData()).get("address"));
				await save();
				return home();
			},
		},
		"/style.css": new Response(Bun.file(`${import.meta.dir}/style.css`)),
	},
	fetch: () => new Response("Not found", { status: 404 }),
});
console.log(`Page Turners on ${server.url}`);
