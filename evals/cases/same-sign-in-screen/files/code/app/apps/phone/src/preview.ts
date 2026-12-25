import trips from "../../../assets/sample-trips.json";
import { app, type State } from "./app.ts";
import type { Icon, View } from "./ui.ts";

const user = { name: "Ana", email: "ana@example.com" };
const states: Record<string, State> = {
	"signed-out": { tab: "trips", trips: [] },
	trips: { user, tab: "trips", trips },
	settings: { user, tab: "settings", trips },
};

const icons: Record<Icon, string> = { plus: "M12 5v14M5 12h14", back: "m15 5-7 7 7 7" };
const place = { start: "flex-start", center: "center", end: "flex-end" };

function draw(view: View): string {
	switch (view.type) {
		case "screen": return `<main${view.background ? ` style="background-image:url(../../assets/${view.background})"` : ""}>${view.children.map(draw).join("")}</main>`;
		case "stack": return `<div class="stack" style="flex-direction:${view.direction};gap:${view.gap}px;align-items:${view.align ? place[view.align] : "stretch"}">${view.children.map(draw).join("")}</div>`;
		case "spacer": return `<i class="spacer"></i>`;
		case "image": return `<img${view.fill ? ` class="fill"` : ""} src="../../assets/${view.source}" alt="${view.label ?? ""}">`;
		case "text": return `<p class="${view.style}">${view.text}</p>`;
		case "button": return view.icon
			? `<button class="icon" aria-label="${view.label}"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2"><path d="${icons[view.icon]}"/></svg></button>`
			: `<button class="${view.style}">${view.label}</button>`;
		case "row": return `<button class="row"><b>${view.title}</b>${view.detail ? `<span>${view.detail}</span>` : ""}</button>`;
	}
}

const css = `body{margin:0;font:17px/1.4 system-ui;color:#23211d}main{box-sizing:border-box;display:flex;flex-direction:column;width:390px;height:844px;padding:60px 20px 40px;background:#fff center/cover}
.stack{display:flex}.spacer{flex:1}p{margin:0}.title{font-size:32px;font-weight:700}.headline{font-weight:600}.caption{color:#746f66;font-size:14px}.fill{width:100%;height:100%;object-fit:cover}
button{border:0;background:none;font:inherit;color:inherit}.primary{height:52px;border-radius:26px;background:#2b6f8a;color:#fff}.plain{align-self:start;padding:0;color:#2b6f8a}.icon{display:grid;place-items:center;width:64px;height:64px;border-radius:50%;background:#fff}.row{display:flex;justify-content:space-between;padding:14px 0}`;

for (const [name, state] of Object.entries(states)) {
	await Bun.write(`dist/phone/${name}.html`, `<!doctype html><html lang="en"><meta charset="utf-8"><title>${name}</title><style>${css}</style>${draw(app(state))}</html>\n`);
}
