import { join } from "node:path";

export interface Message {
	author: string;
	at: string;
	text: string;
}

export interface Chat {
	slug: string;
	name: string;
	messages: Message[];
}

const file = process.env.DATA_FILE ?? join(import.meta.dir, "../data/chats.json");

export async function listChats(): Promise<Chat[]> {
	return Bun.file(file).json();
}

export async function getChat(slug: string): Promise<Chat | undefined> {
	return (await listChats()).find((c) => c.slug === slug);
}
