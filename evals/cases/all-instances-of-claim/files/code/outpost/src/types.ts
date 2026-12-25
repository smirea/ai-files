export type PlayerId = string;
export type Place = "pass" | "mill" | "chapel" | "quarry" | "lake";

/** Cards are places to trade for, or one of the three events. */
export type Card = Place | "airlift" | "clear-skies" | "second-wind";

export interface Player { id: PlayerId; name: string; at: Place; hand: Card[]; supplies: number; ready: boolean }

export interface Decision { kind: "discard"; player: PlayerId; count: number }

export interface Game {
	phase: "lobby" | "actions" | "over";
	players: Player[];
	turn: number;
	actionsLeft: number;
	deck: Card[];
	discard: Card[];
	/** The storm hits these next, first one first. Nobody at the table may look. */
	storm: Place[];
	/** The part of the storm the players have seen. */
	seen: Place[];
	damage: Record<Place, number>;
	depots: Place[];
	/** Waits for one player before the game goes on. */
	pending: Decision | null;
	calm: boolean;
}

export interface Entry { text: string }

/** One player action that can be taken back: what it was and the game before it. */
export interface Undo { by: PlayerId; label: string; before: Game }

export interface World { game: Game; undo: Undo[]; log: Entry[] }

export type Command =
	| { type: "READY"; player: PlayerId }
	| { type: "MOVE"; player: PlayerId; to: Place }
	| { type: "HAUL"; player: PlayerId }
	| { type: "REPAIR"; player: PlayerId }
	| { type: "BUILD"; player: PlayerId }
	| { type: "GIVE"; player: PlayerId; to: PlayerId; card: Card }
	| { type: "MONITOR"; player: PlayerId }
	| { type: "SCAVENGE"; player: PlayerId }
	| { type: "PLAY"; player: PlayerId; card: Card; to?: Place }
	| { type: "DISCARD"; player: PlayerId; cards: Card[] }
	| { type: "END_TURN"; player: PlayerId }
	| { type: "UNDO"; player: PlayerId };
