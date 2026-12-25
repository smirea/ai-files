import { gemoji } from "gemoji";

/** One tap under a message. */
export const quickReactions = ["👍", "❤️", "😂", "🎉", "👀", "🙏"];

const describe = (emoji: string) => gemoji.find((g) => g.emoji === emoji)?.description ?? emoji;

export function reactionBar(messageId: number, counts: Record<string, number>): string {
	return quickReactions
		.map((emoji) => `<button data-react="${emoji}" data-message="${messageId}" title="${describe(emoji)}">${emoji}${counts[emoji] ? ` ${counts[emoji]}` : ""}</button>`)
		.join("");
}
