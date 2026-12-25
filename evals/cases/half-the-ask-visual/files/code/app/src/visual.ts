/** A visual an agent wrote. Strips get their arrows here, so agents don't have to draw them. */
export const visual = (html: string) => `<div class="visual">${html.replaceAll(
	/<div class="strip">/g,
	`<div class="arrows"><button data-step="-1" aria-label="Back">‹</button><button data-step="1" aria-label="More">›</button></div><div class="strip">`,
)}</div>`;
