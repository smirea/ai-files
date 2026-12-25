import type { FileRef, Message, Store } from "./store.ts";

export const escape = (text: string) => Bun.escapeHTML(text);

const css = `
body { font: 16px/1.5 system-ui; margin: 0 auto; max-width: 44rem; padding: 1rem; color: #222; }
nav a { margin-right: 1rem; }
article { border-top: 1px solid #ddd; padding: .75rem 0; }
article header { font-size: .85rem; color: #666; }
article p { margin: .25rem 0; white-space: pre-wrap; overflow-wrap: anywhere; }
article img { max-width: 100%; border-radius: 6px; }
form { display: grid; gap: .5rem; margin-top: 1rem; }
`;

const layout = (title: string, body: string) => `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escape(title)} · Porch</title><style>${css}</style></head>
<body>${body}</body>
</html>`;

const file = (f: FileRef) => f.type.startsWith("image/")
	? `<img src="/files/${f.key}" alt="${escape(f.name)}">`
	: `<a href="/files/${f.key}">${escape(f.name)}</a>`;

const message = (m: Message, store: Store) => `<article id="m${m.id}">
<header>${escape(store.member(m.author)?.name ?? m.author)} · ${new Date(m.at).toLocaleString("en-US")}</header>
<p>${escape(m.text)}</p>
${m.files.map(file).join("\n")}
</article>`;

export const channelPage = (store: Store, channel: { id: string; name: string }) => layout(channel.name, `
<nav>${store.channels().map((c) => `<a href="/c/${c.id}">${escape(c.name)}</a>`).join("")}</nav>
<h1>${escape(channel.name)}</h1>
${store.messages(channel.id).map((m) => message(m, store)).join("\n")}
<form method="post" enctype="multipart/form-data">
<select name="author"><option value="ana">Ana</option><option value="bo">Bo</option><option value="kim">Kim</option></select>
<textarea name="text" rows="3" placeholder="Message"></textarea>
<input type="file" name="files" multiple>
<button>Send</button>
</form>`);
