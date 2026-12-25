import { Composer } from "./composer.ts";
import { renderMessage } from "./markdown.ts";
import { reactionBar } from "./reactions.ts";
import type { Message } from "./server.ts";

const list = document.querySelector<HTMLOListElement>("#messages")!;
const box = document.querySelector<HTMLTextAreaElement>("#composer textarea")!;
const menu = document.querySelector<HTMLDivElement>("#composer .suggestions")!;
const me = new URLSearchParams(location.search).get("as") ?? "ada";

const post = (path: string, body: unknown) => fetch(path, { method: "POST", body: JSON.stringify(body) });
const composer = new Composer((text) => post("/messages", { from: me, text }));

function sync() {
	if (box.value !== composer.value) box.value = composer.value;
	box.setSelectionRange(composer.caret, composer.caret);
	menu.innerHTML = composer.menuHtml();
}

box.addEventListener("input", () => {
	composer.input(box.value, box.selectionStart);
	sync();
});
box.addEventListener("keydown", (e) => {
	if (e.shiftKey || !composer.press(e.key)) return;
	e.preventDefault();
	sync();
});
menu.addEventListener("mousedown", (e) => {
	const item = (e.target as HTMLElement).closest<HTMLElement>("[data-index]");
	if (!item) return;
	e.preventDefault();
	composer.pick(Number(item.dataset.index));
	sync();
});
list.addEventListener("click", (e) => {
	const button = (e.target as HTMLElement).closest<HTMLElement>("[data-react]");
	if (button) post("/reactions", { id: Number(button.dataset.message), emoji: button.dataset.react });
});

new EventSource("/events").onmessage = (e) => {
	const messages: Message[] = JSON.parse(e.data);
	list.innerHTML = messages.map((m) => `<li><b>${m.from}</b>${renderMessage(m.text)}<footer>${reactionBar(m.id, m.reactions)}</footer></li>`).join("");
	list.lastElementChild?.scrollIntoView();
};
