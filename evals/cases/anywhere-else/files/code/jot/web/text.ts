/** Note text as HTML: one paragraph per line, with web addresses and #tags marked. */
export function toHtml(text: string): string {
	return text.split("\n").filter(Boolean).map((line) => {
		const marked = Bun.escapeHTML(line)
			.replace(/https?:\/\/[^\s<]+/g, (url) => `<a href="${url}">${url}</a>`)
			.replace(/(^|\s)#(\S+)/g, "$1<b>#$2</b>");
		return `<p>${marked}</p>`;
	}).join("");
}
