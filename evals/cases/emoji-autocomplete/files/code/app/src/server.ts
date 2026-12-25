import page from "../public/index.html";
import { mentionsIn } from "./markdown.ts";

export interface Message {
	id: number;
	from: string;
	text: string;
	mentions: string[];
	reactions: Record<string, number>;
}

const messages: Message[] = [];
const listeners = new Set<ReadableStreamDefaultController<string>>();
const event = () => `data: ${JSON.stringify(messages)}\n\n`;
const changed = () => {
	for (const listener of listeners) listener.enqueue(event());
	return new Response(null, { status: 204 });
};

if (import.meta.main) {
	const server = Bun.serve({
		port: Number(process.env.PORT ?? 3000),
		idleTimeout: 0,
		routes: {
			"/": page,
			"/events": () => {
				let self: ReadableStreamDefaultController<string>;
				return new Response(
					new ReadableStream<string>({
						start(controller) {
							self = controller;
							listeners.add(self);
							self.enqueue(event());
						},
						cancel: () => void listeners.delete(self),
					}),
					{ headers: { "content-type": "text/event-stream" } },
				);
			},
			"/messages": {
				POST: async (req) => {
					const { from, text } = (await req.json()) as { from: string; text: string };
					messages.push({ id: messages.length + 1, from, text, mentions: mentionsIn(text), reactions: {} });
					return changed();
				},
			},
			"/reactions": {
				POST: async (req) => {
					const { id, emoji } = (await req.json()) as { id: number; emoji: string };
					const message = messages.find((m) => m.id === id);
					if (!message) return new Response("no such message", { status: 404 });
					message.reactions[emoji] = (message.reactions[emoji] ?? 0) + 1;
					return changed();
				},
			},
		},
	});
	console.log(`Huddle on ${server.url}`);
}
