import { visual } from "./visual.ts";

export interface Message { from: string; time: string; text: string; agent?: boolean; visual?: string }
export interface Channel { channels: string[]; open: string; messages: Message[] }

const text = (s: string) => Bun.escapeHTML(s);

const message = (m: Message) => `
		<article class="message">
			<div class="avatar${m.agent ? " agent" : ""}">${text(m.from[0])}</div>
			<div class="body">
				<header><b>${text(m.from)}</b> <time>${m.time}</time></header>
				<p>${text(m.text)}</p>
				${m.visual ? visual(m.visual) : ""}
			</div>
		</article>`;

export const page = (c: Channel, css: string, js: string) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<title>#${text(c.open)}</title>
<style>${css}</style>
</head>
<body>
<nav>${c.channels.map((n) => `<a href="#"${n === c.open ? ` aria-current="page"` : ""}># ${text(n)}</a>`).join("")}</nav>
<main>
	<h1># ${text(c.open)}</h1>
	<div class="messages">${c.messages.map(message).join("")}
	</div>
	<form><input placeholder="Message #${text(c.open)}"></form>
</main>
<script type="module">${js}</script>
</body>
</html>
`;
