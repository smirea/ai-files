import { expect, test } from "bun:test";
import { renderChannel } from "./channel.ts";
import type { Channel, Message } from "./types.ts";

const channel = (...messages: Partial<Message>[]): Channel => ({
	name: "garden",
	me: "ana",
	people: [
		{ id: "ana", name: "Ana", color: "#a33" },
		{ id: "ben", name: "Ben", color: "#33a" },
	],
	messages: messages.map((m, i) => ({ id: `${i}`, author: "ben", at: `2027-03-02T09:0${i}:00Z`, text: "hi", ...m })),
});

test("messages by one person in quick succession share a header", () => {
	expect(renderChannel(channel({}, {})).match(/<header>/g)).toHaveLength(1);
	expect(renderChannel(channel({}, { author: "ana" })).match(/<header>/g)).toHaveLength(2);
});

test("text is escaped, then formatted", () => {
	const html = renderChannel(channel({ text: "**<b>** @ana" }));
	expect(html).toContain("<strong>&lt;b&gt;</strong>");
	expect(html).toContain(`<span class="mention me">@Ana</span>`);
});

test("a reaction shows its count and who picked it", () => {
	const html = renderChannel(channel({ reactions: { "🎉": ["ana", "ben"] } }));
	expect(html).toContain("🎉 2</button>");
	expect(html).toContain(`title="You and Ben"`);
});
