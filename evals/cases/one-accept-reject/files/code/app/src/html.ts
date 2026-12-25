export const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");

export const page = (title: string, me: string, people: string[], body: string) => `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<title>${escape(title)}</title>
<link rel="stylesheet" href="/style.css">
<nav><a href="/">Itinerary</a><a href="/lists">Lists</a><form method="post" action="/me">${people.map((name) => `<button name="me" value="${name}"${name === me ? ` aria-pressed="true"` : ""}>${name}</button>`).join("")}</form></nav>
${body}
</html>
`;
