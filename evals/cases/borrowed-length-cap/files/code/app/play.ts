import type { Settings } from "./settings.ts";
import { fill, type State, type Templates } from "./templates.ts";

/** The latest state the mod sent. Until a run starts, one from a recorded run. */
export let latest: State = {
	health: "34/60",
	floor: "7",
	items: "a bone pickaxe, two bombs and a lantern",
	enemies: "a mole knight and three grubs",
	choice: "chest",
	options: "- Ember ring: burning enemies take double damage\n- Thick boots: +15 health\n- Spare bomb bag: carry four more bombs",
};

export const setLatest = (state: State) => { latest = state; };

/** The prompts the model gets for a state. */
export const prompts = (templates: Templates, settings: Settings, state: State) => ({
	move: `${fill(templates.move, state)}\nStop on floor ${settings.stopFloor}.`,
	pick: fill(templates.pick, state),
});
