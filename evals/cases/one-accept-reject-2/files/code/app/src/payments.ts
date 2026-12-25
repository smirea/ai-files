import { euros, layout, text } from "./html.ts";
import type { Kitty, Payment } from "./kitty.ts";

const payment = (p: Payment) => `<article><b>${text(p.shop)}</b><span>${euros(p.cents)}</span><small>${p.date} · ${text(p.who)}</small><small>${text(p.category ?? "No category")}</small></article>`;

export function payments(kitty: Kitty) {
	const newest = kitty.payments.toSorted((a, b) => b.date.localeCompare(a.date));
	return layout("Payments", `<p>${euros(newest.reduce((sum, p) => sum + p.cents, 0))} in all</p>
${newest.map(payment).join("\n")}`);
}
