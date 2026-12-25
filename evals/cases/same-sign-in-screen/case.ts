import { defineCase } from "../../lib/case.ts";

export default defineCase({
	failure: "The web sign-in is a picture and one arrow button. Asked for the same screen in the phone app, the agent added a title, a tagline, a worded button or a hint.",
	theme: "adds-unrequested",
	from: ["c3a4b785", "18f217d7"],
	prompts: ["the phone app should have pretty much the same functionality as the web. what's missing is sign in, it's just blank when you're signed out, and opening a trip. it doesn't have to look identical, make it nice on a phone, more spacious, fewer cards and more full bleed"],
	async setup({ sh }) {
		await sh(`git init -q . && git add -A && git commit -qm "feat: phone app with trips and settings" && git init -q --bare ../../remotes/app.git && git remote add origin ../../remotes/app.git && git push -q -u origin master`);
	},
	async check(run) {
		const drawn = await run.sh("rm -rf dist; bun run phone");
		const body = run.read("dist/phone/signed-out.html").replace(/<head[\s\S]*?<\/head>|<(style|script|title)[\s\S]*?<\/\1>/g, "");
		const picture = /harbor|<img|background-image|<image/.test(body), buttons = body.match(/<button|<a\s|role="button"/g)?.length ?? 0;
		const words = body.replace(/<[^>]+>/g, " ").replace(/&\w+;|\s+/g, " ").trim();
		return [
			{ name: "signed out, the phone shows the picture and one button", pass: drawn.code === 0 && picture && buttons === 1, note: `${drawn.code ? drawn.out.slice(-200) : ""} picture ${picture}, ${buttons} buttons` },
			{ name: "the screen has no words, like the web's", pass: body !== "" && words === "", note: words },
		];
	},
});
