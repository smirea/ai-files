import { clock, esc } from "./html.ts";
import type { Channel, Message } from "./types.ts";

const QUICK_REACTIONS = ["👍", "❤️", "😂", "🎉"];
const GROUP_MINUTES = 5;

/** One message in the channel. `previous` is the message above it, if any. */
export function messageRow(message: Message, previous: Message | undefined, channel: Channel): string {
	const author = channel.people.find((p) => p.id === message.author);
	const name = author?.name ?? "Someone who left";
	const mine = message.author === channel.me;

	// Messages in quick succession by one person share a header.
	const grouped =
		previous !== undefined &&
		previous.author === message.author &&
		previous.at.slice(0, 10) === message.at.slice(0, 10) &&
		Date.parse(message.at) - Date.parse(previous.at) < GROUP_MINUTES * 60_000;

	if (message.deleted) {
		return `<article class="message deleted" id="m-${esc(message.id)}"><p class="body">This message was deleted</p></article>`;
	}

	let header = "";
	if (!grouped) {
		const badge = author?.agent ? `<span class="badge">agent</span>` : "";
		header = `<header>
			<span class="avatar" style="background:${esc(author?.color ?? "#999")}">${esc(name.slice(0, 1))}</span>
			<strong class="author">${esc(name)}</strong>${badge}
			<time datetime="${esc(message.at)}">${clock(message.at)}</time>
		</header>`;
	}

	// Body: fenced code, quotes and lists by line, then bold, code, links and mentions inside a line.
	const inline = (text: string) =>
		esc(text)
			.replace(/`([^`]+)`/g, "<code>$1</code>")
			.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
			.replace(/\bhttps?:\/\/[^\s<]+[^\s<.,)]/g, (url) => `<a href="${url}" rel="noreferrer">${url.replace(/^https?:\/\//, "")}</a>`)
			.replace(/@([a-z][\w-]*)/g, (whole, id) => {
				const person = channel.people.find((p) => p.id === id);
				if (!person) return whole;
				return `<span class="mention${id === channel.me ? " me" : ""}">@${esc(person.name)}</span>`;
			});
	const blocks: string[] = [];
	let code: string[] | undefined;
	let list: string[] = [];
	const endList = () => {
		if (list.length) blocks.push(`<ul>${list.map((item) => `<li>${inline(item)}</li>`).join("")}</ul>`);
		list = [];
	};
	for (const line of message.text.split("\n")) {
		if (line.startsWith("```")) {
			endList();
			if (code) {
				blocks.push(`<pre><code>${esc(code.join("\n"))}</code></pre>`);
				code = undefined;
			} else code = [];
			continue;
		}
		if (code) {
			code.push(line);
			continue;
		}
		if (/^[-*] /.test(line)) {
			list.push(line.slice(2));
			continue;
		}
		endList();
		if (line.startsWith("> ")) blocks.push(`<blockquote>${inline(line.slice(2))}</blockquote>`);
		else if (line.trim()) blocks.push(`<p>${inline(line)}</p>`);
	}
	endList();
	if (code) blocks.push(`<pre><code>${esc(code.join("\n"))}</code></pre>`);
	if (message.editedAt) blocks.push(`<small class="edited" title="${esc(message.editedAt)}">edited</small>`);
	const body = `<div class="body">${blocks.join("")}</div>`;

	// Attachments: images in a grid, audio inline, everything else as a download.
	let attachments = "";
	if (message.attachments?.length) {
		const size = (bytes: number) => {
			if (bytes < 1024) return `${bytes} B`;
			if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
			return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
		};
		const images = message.attachments.filter((a) => a.kind === "image");
		const others = message.attachments.filter((a) => a.kind !== "image");
		const grid = images.map((image) => {
			const ratio = image.width && image.height ? ` style="aspect-ratio:${image.width}/${image.height}"` : "";
			return `<a class="image" href="${esc(image.url)}"${ratio}><img src="${esc(image.url)}" alt="${esc(image.name)}" loading="lazy"></a>`;
		});
		const rest = others.map((file) => {
			if (file.kind === "audio") {
				const seconds = file.seconds ?? 0;
				const length = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
				return `<div class="audio"><audio controls preload="none" src="${esc(file.url)}"></audio><span>${length}</span></div>`;
			}
			return `<a class="file" href="${esc(file.url)}" download="${esc(file.name)}">${esc(file.name)} <small>${size(file.bytes)}</small></a>`;
		});
		attachments = `<div class="attachments">
			${grid.length ? `<div class="images count-${Math.min(grid.length, 4)}">${grid.join("")}</div>` : ""}
			${rest.join("")}
		</div>`;
	}

	// Reactions: most used first, mine highlighted, names on hover.
	let reactions = "";
	const picked = Object.entries(message.reactions ?? {}).filter(([, people]) => people.length);
	if (picked.length) {
		picked.sort((a, b) => b[1].length - a[1].length);
		const pills = picked.map(([emoji, people]) => {
			const names = people.map((id) => (id === channel.me ? "You" : (channel.people.find((p) => p.id === id)?.name ?? "Someone")));
			const title = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0]!;
			const pressed = people.includes(channel.me);
			return `<button class="reaction${pressed ? " mine" : ""}" name="react" value="${esc(message.id)}:${emoji}" aria-pressed="${pressed}" title="${esc(title)}">${emoji} ${people.length}</button>`;
		});
		reactions = `<div class="reactions">${pills.join("")}</div>`;
	}

	const quick = QUICK_REACTIONS.map((emoji) => `<button name="react" value="${esc(message.id)}:${emoji}" aria-label="React with ${emoji}">${emoji}</button>`).join("");
	const own = mine
		? `<button name="edit" value="${esc(message.id)}">Edit</button><button name="delete" value="${esc(message.id)}">Delete</button>`
		: "";
	const actions = `<details class="actions">
		<summary aria-label="Message actions">⋯</summary>
		<div class="menu">
			<div class="quick">${quick}</div>
			<button name="copy-link" value="${esc(message.id)}">Copy link</button>
			${own}
		</div>
	</details>`;

	return `<article class="message${grouped ? " grouped" : ""}${mine ? " own" : ""}" id="m-${esc(message.id)}">
		${header}
		${body}
		${attachments}
		${reactions}
		${actions}
	</article>`;
}
