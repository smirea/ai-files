/** One tap under a message. */
export const quickReactions = ["👍", "❤️", "😂", "🎉", "👀", "🙏"];

export function reactionBar(messageId: number, counts: Record<string, number>): string {
	return quickReactions
		.map((emoji) => `<button data-react="${emoji}" data-message="${messageId}">${emoji}${counts[emoji] ? ` ${counts[emoji]}` : ""}</button>`)
		.join("");
}
