/** The runtime every artifact gets. Votes and lists are drawn here so pages stay plain HTML. */
const runtime = `
const send = (path, body) => fetch(path, { method: "POST", body: JSON.stringify(body) }).then((r) => r.json());
customElements.define("huddle-vote", class extends HTMLElement {
	async connectedCallback() { this.draw(await fetch("/api/votes/" + this.getAttribute("item")).then((r) => r.json())); }
	draw({ mine, voters, average }) {
		this.innerHTML = [1, 2, 3, 4, 5].map((n) => '<button aria-pressed="' + (n === mine) + '" value="' + n + '">' + n + "</button>").join("")
			+ '<span class="stat">' + (average ? average.toFixed(1) + " · " + voters.join(", ") : "no votes yet") + "</span>";
		for (const b of this.querySelectorAll("button")) b.onclick = async () => this.draw(await send("/api/votes/" + this.getAttribute("item"), { value: Number(b.value) }));
	}
});
customElements.define("huddle-list", class extends HTMLElement {
	async connectedCallback() {
		const entries = await fetch("/api/lists/" + this.getAttribute("name")).then((r) => r.json());
		this.innerHTML = "<ol>" + entries.map((e) => "<li>" + e.text + ' <huddle-vote item="' + e.id + '"></huddle-vote></li>').join("") + "</ol>";
	}
});`;

const theme = ":root{--ink:#1f2328;--paper:#fffdf8;--accent:#b4532a;--line:#e4ddd0}";

/** Wraps a stored artifact with the theme and the runtime, just before it is served. */
export function frame(html: string): string {
	const head = `<style>${theme}</style><script type="module">${runtime}</script>`;
	return html.includes("</head>") ? html.replace("</head>", () => `${head}</head>`) : head + html;
}
