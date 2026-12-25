import { euros, layout, text } from "./html.ts";
import type { Kitty, Receipt } from "./kitty.ts";

function receipt(kitty: Kitty, r: Receipt) {
	const paid = kitty.payments.find((p) => p.id === r.payment);
	return `<article><b>${text(r.shop)}</b><span>${euros(r.cents)}</span><small>${paid ? `Goes with ${text(paid.shop)} on ${paid.date}` : "No payment yet"}</small>${r.unsure ? `
	<form method="post" action="/receipts/${r.id}"><button class="sure" name="answer" value="keep">Keep</button><button class="back" name="answer" value="unlink">Unlink</button></form>` : ""}</article>`;
}

export const receipts = (kitty: Kitty) => layout("Receipts", kitty.receipts.map((r) => receipt(kitty, r)).join("\n"));

/** Somebody looked at a match the app made. */
export function answerReceipt(kitty: Kitty, id: string, answer: string) {
	const r = kitty.receipts.find((one) => one.id === id);
	if (!r) return;
	delete r.unsure;
	if (answer === "unlink") delete r.payment;
}
