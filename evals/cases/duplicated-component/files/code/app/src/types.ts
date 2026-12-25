export interface Person {
	id: string;
	name: string;
	color: string;
	/** Agents post through the API and get a badge. */
	agent?: boolean;
}

export interface Attachment {
	kind: "image" | "audio" | "file";
	url: string;
	name: string;
	bytes: number;
	width?: number;
	height?: number;
	seconds?: number;
}

export interface Message {
	id: string;
	author: string;
	/** ISO time. */
	at: string;
	text: string;
	editedAt?: string;
	deleted?: boolean;
	/** Emoji to the ids of the people who picked it. */
	reactions?: Record<string, string[]>;
	attachments?: Attachment[];
	/** Id of the message this one replies to. The API only accepts top-level messages here. */
	replyTo?: string;
}

export interface Channel {
	name: string;
	/** The person looking at the page. */
	me: string;
	people: Person[];
	messages: Message[];
	/** Last message `me` has seen. */
	lastRead?: string;
}
