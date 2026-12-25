/** What a connected agent is told before it writes an artifact. Sent as the MCP server's instructions. */

const page = `An artifact is one self-contained HTML page. Write it for people on phones first: one column, readable without zooming, no build step. Put the answer at the top and the details below it. Republish the same id when a plan changes, so the group keeps one link.`;

const visuals = `Use the group's colors through the CSS variables --ink, --paper, --accent and --line. Prefer a map, a timeline or a table over paragraphs. Give every picture a caption with its source.`;

const votes = `To let people choose, put <huddle-vote item="short-stable-id"></huddle-vote> next to each option. The frame draws the buttons, who voted and the average. Keep an item's id when you republish, or its votes are lost.`;

const lists = `To let people keep a list, such as things to pack or places to eat, use <huddle-list name="packing"></huddle-list>. The frame draws every entry with its own votes, so everyone sees what the group prefers.`;

export function guide(features: { votes: boolean; lists: boolean }): string {
	return [page, visuals, features.votes && votes, features.lists && lists].filter(Boolean).join("\n\n");
}
