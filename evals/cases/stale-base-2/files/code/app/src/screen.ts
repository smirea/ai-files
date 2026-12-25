import { type Item, type Order, orders, price, total } from "./orders.ts";

const line = ({ name, count, cents, note }: Item) => `<li><b>${count}×</b> ${name} <span>${price(count * cents)}</span>${note ? `<em>${note}</em>` : ""}</li>`;

const card = (order: Order) => `<section>
<h2>Table ${order.table}</h2>
<p>#${order.number} · ${order.at}</p>
<ul>${order.items.map(line).join("")}</ul>
<footer>${price(total(order))}</footer>
</section>`;

export const screen = (all: Order[]) => `<!doctype html><meta charset="utf-8"><title>Orders</title>
<style>body { display: flex; gap: 16px; font: 20px system-ui; background: #222 } section { background: #fff; padding: 16px; border-radius: 8px } em { display: block; color: #b00 }</style>
${all.map(card).join("\n")}`;

if (import.meta.main) console.log(screen(orders));
