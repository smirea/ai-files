import { Marked, type Token, type Tokens } from "marked";
import { people } from "./people.ts";

const mention = /(?<![\w@])@([a-z0-9-]+)/gi;
const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const marked = new Marked({ gfm: true, breaks: true, renderer: { html: (token) => escape(token.text) } });

/** Visits what the sender wrote as prose. Code, raw HTML and image descriptions are left out. */
export function walkText(tokens: Token[], visit: (token: Tokens.Text) => void) {
	for (const token of tokens) {
		if (token.type === "list") for (const item of (token as Tokens.List).items) walkText(item.tokens, visit);
		else if (token.type === "table") for (const cell of [(token as Tokens.Table).header, ...(token as Tokens.Table).rows].flat()) walkText(cell.tokens, visit);
		else if (token.type === "image") continue;
		else if ("tokens" in token && token.tokens) walkText(token.tokens, visit);
		else if (token.type === "text") visit(token as Tokens.Text);
	}
}

const personFor = (handle: string) => people.find((p) => p.handle === handle.toLowerCase());

export function renderMessage(text: string): string {
	const tokens = marked.lexer(text);
	walkText(tokens, (token) => {
		token.text = (token.escaped ? token.text : escape(token.text)).replace(mention, (all, handle) => {
			const person = personFor(handle);
			return person ? `<span class="mention">@${person.name}</span>` : all;
		});
		token.escaped = true;
	});
	return marked.parser(tokens);
}

/** Handles of the people a message should notify. */
export function mentionsIn(text: string): string[] {
	const found = new Set<string>();
	walkText(marked.lexer(text), (token) => {
		for (const [, handle] of token.text.matchAll(mention)) if (personFor(handle)) found.add(handle.toLowerCase());
	});
	return [...found];
}
