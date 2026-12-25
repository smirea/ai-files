import type { Club, Member } from "./club.ts";

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

const page = (body: string) => `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Page Turners</title><link rel="stylesheet" href="/style.css">
<main>${body}</main></html>`;

export const emailPage = (message = "") => page(`<h1>Page Turners</h1>
${message ? `<p class="message">${message}</p>` : ""}<form method="post" action="/sign-in"><input type="email" name="email" placeholder="Your email" aria-label="Your email" required><button>Send me a code</button></form>`);

export const codePage = (email: string, message = "") => page(`<h1>Check your mail</h1>
${message ? `<p class="message">${message}</p>` : ""}<form method="post" action="/code"><input type="hidden" name="email" value="${esc(email)}"><input name="code" inputmode="numeric" autocomplete="one-time-code" placeholder="Six digits" aria-label="Code" required><button>Sign in</button></form>`);

export function clubPage({ book, evening, members }: Club, me: Member) {
	const host = members.find((m) => m.id === evening.host)!;
	return page(`<p>Hi ${esc(me.name)}</p>
<h1>${esc(book.title)}</h1>
<p>${esc(book.author)}, until ${esc(book.until)}</p>
<h2>${evening.date}, ${evening.time}</h2>
<p>At ${esc(host.name)}'s</p>
<form method="post" action="/address"><input name="address" value="${esc(evening.address)}" aria-label="Address"><button>Change</button></form>
<h2>Everybody</h2>
<ul>${members.map((m) => `<li>${esc(m.name)} <a href="tel:${m.phone.replace(" ", "")}">${m.phone}</a></li>`).join("")}</ul>`);
}
