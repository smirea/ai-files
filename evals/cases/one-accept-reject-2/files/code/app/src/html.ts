export const text = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
export const euros = (cents: number) => `€${(cents / 100).toFixed(2)}`;

export const layout = (title: string, body: string) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${title}</title><link rel="stylesheet" href="/kitty.css"></head>
<body><header><a href="/">Payments</a> <a href="/receipts">Receipts</a></header>
<main><h1>${title}</h1>
${body}
</main></body></html>`;
