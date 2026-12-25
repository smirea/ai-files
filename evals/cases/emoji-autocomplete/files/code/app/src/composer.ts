import { people } from "./people.ts";

interface Suggestion {
	label: string;
	insert: string;
}

interface Menu {
	/** Where the text being completed starts. */
	start: number;
	items: Suggestion[];
	selected: number;
}

const MAX_ITEMS = 6;

function suggest(text: string, caret: number): Menu | null {
	const typed = /(?<![\w@])@([a-z0-9-]*)$/i.exec(text.slice(0, caret));
	if (!typed) return null;
	const query = typed[1].toLowerCase();
	const items = people
		.filter((p) => p.handle.startsWith(query) || p.name.toLowerCase().startsWith(query))
		.slice(0, MAX_ITEMS)
		.map((p) => ({ label: `${p.name} @${p.handle}`, insert: `@${p.handle} ` }));
	return items.length ? { start: typed.index, items, selected: 0 } : null;
}

export class Composer {
	value = "";
	caret = 0;
	menu: Menu | null = null;

	constructor(private onSend: (text: string) => void) {}

	/** The text box changed, or the caret moved. */
	input(value: string, caret = value.length) {
		this.value = value;
		this.caret = caret;
		this.menu = suggest(value, caret);
	}

	/** Returns true when the key was used here and the text box should ignore it. */
	press(key: string): boolean {
		if (this.menu) {
			const { items, selected } = this.menu;
			if (key === "ArrowDown") this.menu.selected = (selected + 1) % items.length;
			else if (key === "ArrowUp") this.menu.selected = (selected + items.length - 1) % items.length;
			else if (key === "Escape") this.menu = null;
			else if (key === "Enter" || key === "Tab") this.pick(selected);
			else return false;
			return true;
		}
		if (key !== "Enter") return false;
		const text = this.value.trim();
		this.input("");
		if (text) this.onSend(text);
		return true;
	}

	pick(index: number) {
		if (!this.menu) return;
		const { start, items } = this.menu;
		const before = this.value.slice(0, start) + items[index].insert;
		this.input(before + this.value.slice(this.caret), before.length);
	}

	menuHtml(): string {
		if (!this.menu) return "";
		const { items, selected } = this.menu;
		return `<ul class="menu">${items.map((item, i) => `<li data-index="${i}"${i === selected ? ' class="selected"' : ""}>${item.label}</li>`).join("")}</ul>`;
	}
}
