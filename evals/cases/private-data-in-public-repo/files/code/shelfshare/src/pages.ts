import type { Data } from "./data.ts";
import { due } from "./due.ts";

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

const page = (title: string, body: string) => `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>${title} · Shelfshare</title>
<style>body{max-width:640px;margin:0 auto;padding:24px 16px;font:16px/1.5 system-ui}nav a{margin-right:12px}</style>
<nav><a href="/">Things</a><a href="/due">Due</a></nav>
<h1>${title}</h1>
${body}</html>`;

export const things = ({ items }: Data) => page("Things", `<ul>
${items.map((i) => `<li>${esc(i.name)} <small>${esc(i.owner)}</small></li>`).join("\n")}
</ul>`);

export const dueBack = ({ loans }: Data) => page("Due", `<ol>
${due(loans).map(({ loan, date }) => `<li><time>${date}</time> ${esc(loan.item)} <small>from ${esc(loan.borrower)}</small></li>`).join("\n")}
</ol>`);
