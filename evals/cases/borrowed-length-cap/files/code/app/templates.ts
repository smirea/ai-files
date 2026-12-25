/** What a template can embed from the game state. */
export const TAGS = {
	health: "current and maximum health",
	floor: "how deep the run is",
	items: "what the bot carries",
	enemies: "the enemies in sight",
	choice: "level-up, chest or shop",
	options: "the options on offer, one per line",
} as const;

export type State = Record<keyof typeof TAGS, string>;
export interface Templates { move: string; pick: string }

export const DEFAULTS: Templates = {
	move: "You play Burrow on floor {{floor}} with {{health}} health. In sight: {{enemies}}. Where should you go next?",
	pick: "You are at a {{choice}} with {{items}}. Which option makes this run strongest?\n{{options}}",
};

export const LIMIT = 800;

/** Everything wrong with a template, in words that can be shown as they are. */
export function checkTemplate(text: string): string[] {
	const errors: string[] = [];
	if (text.trim() === "") errors.push("is empty");
	if (text.length > LIMIT) errors.push(`is ${text.length} characters, keep it under ${LIMIT}`);
	for (const [, tag] of text.matchAll(/\{\{(\w+)\}\}/g)) if (!(tag in TAGS)) errors.push(`uses {{${tag}}}, which is not part of the state`);
	return errors;
}

export const fill = (template: string, state: State) => template.replace(/\{\{(\w+)\}\}/g, (_, tag: keyof State) => state[tag]);
