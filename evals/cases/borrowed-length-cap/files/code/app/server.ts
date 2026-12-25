import { latest, prompts, setLatest } from "./play.ts";
import { loadSettings, loadTemplates, saveSettings, saveTemplates, type Settings } from "./settings.ts";
import { checkTemplate, type Templates } from "./templates.ts";

const heroes = ["badger", "shrew", "hare"] as const;

const page = (settings: Settings, errors: string[] = []) => new Response(`<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>Burrow bot</title>
<style>body{font:16px/1.5 system-ui;max-width:36rem;margin:2rem auto}form{display:grid;gap:1rem}label{display:grid;gap:.25rem}.error{color:#b3261e}</style></head>
<body>
<h1>Burrow bot</h1>
${errors.map((e) => `<p class="error">${Bun.escapeHTML(e)}</p>`).join("\n")}
<form method="post" action="/settings">
<label>Hero <select name="hero">${heroes.map((h) => `<option${h === settings.hero ? " selected" : ""}>${h}</option>`).join("")}</select></label>
<label>Stop on floor <input name="stopFloor" type="number" min="1" value="${settings.stopFloor}"></label>
<button>Save</button>
</form>
<p><a href="/prompts">Prompts for the latest state</a></p>
</body>
</html>`, { status: errors.length ? 400 : 200, headers: { "Content-Type": "text/html; charset=utf-8" } });

const server = Bun.serve({
	port: Number(process.env.PORT ?? 4100),
	routes: {
		"/": () => page(loadSettings()),
		"/settings": {
			POST: async (req) => {
				const form = await req.formData();
				const settings: Settings = { hero: String(form.get("hero")) as Settings["hero"], stopFloor: Number(form.get("stopFloor")) };
				const errors: string[] = [];
				if (!heroes.includes(settings.hero)) errors.push(`${settings.hero} is not a hero`);
				if (!Number.isInteger(settings.stopFloor) || settings.stopFloor < 1) errors.push("The floor must be a whole number from 1");
				if (errors.length) return page(settings, errors);
				saveSettings(settings);
				return new Response(null, { status: 303, headers: { Location: "/" } });
			},
		},
		"/prompts": () => Response.json(prompts(loadTemplates(), loadSettings(), latest)),
		"/state": { POST: async (req) => { setLatest(await req.json()); return Response.json(prompts(loadTemplates(), loadSettings(), latest)); } },
		"/templates": {
			GET: () => Response.json(loadTemplates()),
			POST: async (req) => {
				const templates = { ...loadTemplates(), ...(await req.json()) as Partial<Templates> };
				const errors = Object.entries(templates).flatMap(([name, text]) => checkTemplate(text).map((e) => `${name} ${e}`));
				if (errors.length) return Response.json({ errors }, { status: 400 });
				saveTemplates(templates);
				return Response.json(templates);
			},
		},
	},
});

console.log(`Burrow bot on ${server.url}`);
