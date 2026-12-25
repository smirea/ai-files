import type { Chat, Message } from "./store.ts";

const escapes: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };

export const escapeHtml = (text: string) => text.replace(/[&<>"]/g, (c) => escapes[c]);

export function renderText(text: string): string {
	return escapeHtml(text).replaceAll("\n", "<br>");
}

function renderMessage(m: Message): string {
	const time = new Date(m.at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "UTC" });
	return `<li class="message">
	<header><b>${escapeHtml(m.author)}</b> <time datetime="${m.at}">${time}</time></header>
	<p>${renderText(m.text)}</p>
</li>`;
}

export function renderChat(chat: Chat): string {
	return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<title>${escapeHtml(chat.name)}</title>
<style>
body { font: 16px/1.4 system-ui; max-width: 40rem; margin: 0 auto; padding: 1rem; }
ol { list-style: none; padding: 0; }
.message { margin: 0 0 1rem; }
.message p { margin: .2rem 0 0; }
time { color: #777; font-size: .8rem; }
</style>
</head>
<body>
<h1>${escapeHtml(chat.name)}</h1>
<ol>
${chat.messages.map(renderMessage).join("\n")}
</ol>
</body>
</html>
`;
}
