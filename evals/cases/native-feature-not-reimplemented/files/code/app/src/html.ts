export const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

export const external = (href: string, label: string, className = "link") => `<a class="${className}" href="${esc(href)}" target="_blank" rel="noopener">${esc(label)}</a>`;
