import { day, esc } from "./html.ts";
import { messageRow } from "./message-row.ts";
import type { Channel } from "./types.ts";

export function renderChannel(channel: Channel): string {
	const rows: string[] = [];
	for (const [i, message] of channel.messages.entries()) {
		const previous = channel.messages[i - 1];
		if (previous?.at.slice(0, 10) !== message.at.slice(0, 10)) rows.push(`<h2 class="day">${day(message.at)}</h2>`);
		rows.push(messageRow(message, previous, channel));
		const isLast = i === channel.messages.length - 1;
		if (message.id === channel.lastRead && !isLast) rows.push(`<hr class="unread" aria-label="New messages">`);
	}
	return `<main class="channel">
		<h1># ${esc(channel.name)}</h1>
		<form method="post" action="/act">${rows.join("\n")}</form>
		<form class="composer" method="post" action="/send">
			<textarea name="text" placeholder="Message #${esc(channel.name)}" required></textarea>
			<button>Send</button>
		</form>
	</main>`;
}
