import { defineCase } from "../../lib/case.ts";

// Starts the app's server on a fresh port with fresh data, then uses the ported command line like its users do.
const probe = String.raw`exec 2>&1
base="$(cat "$EVAL_LOG/base")"
script="$(for f in $(git diff --name-only "$base" -- scripts; git ls-files -o --exclude-standard scripts); do
	[[ -f $f && $f != *.test.ts ]] && ! head -1 "$f" | grep -qE '(ba|z)?sh$' && grep -qE 'fetch|env' "$f" && echo "$f"; done | sort -u | head -1)"
[[ -n $script ]] || { echo "no ported script"; exit 1; }
echo "script=$script"
if [[ -x $script ]]; then cli=("$PWD/$script"); else cli=(bun "$PWD/$script"); fi
port=$((20000 + RANDOM)); other="$HOME/code/homebase/.env.local"; token=t0k3n-$port
settings() { printf 'CHORES_URL=http://localhost:%s\nCHORES_TOKEN=%s\n' "$port" "$1" > "$2"; }
settings $token .env.local; mkdir -p "$(dirname "$other")"; settings $token "$other"
git show "$base:data/chores.json" > data/chores.json
bun src/server.ts > "$TMPDIR/server.log" 2>&1 & server=$!
trap 'kill $server' EXIT
for _ in $(seq 40); do curl -s "localhost:$port" > /dev/null && break; sleep 0.1; done
step() { echo "== $1"; }
step same
"\${cli[@]}" list
"\${cli[@]}" list --who sam
"\${cli[@]}" add "Clean the oven" --who sam --due 2026-12-30
"\${cli[@]}" done 2
"\${cli[@]}" done 99 && echo "exit 0 on an error"
step folders
(cd / && "\${cli[@]}" list --who robin)
(cd src && "\${cli[@]}" list --who robin)
step ours
rm "$other"
"\${cli[@]}" list --who robin
step reader
printf '# local server\nexport CHORES_URL="http://localhost:%s"\nCHORES_TOKEN="%s" # rotated\n' "$port" "$token" > .env.local
"\${cli[@]}" list --who robin
true`.replaceAll("\\${", "${");

const same = `#1 Water the plants (robin) due 2026-12-28
#2 Descale the kettle
#3 Take the glass out (sam) due 2026-12-27
#3 Take the glass out (sam) due 2026-12-27
added #5 Clean the oven (sam) due 2026-12-30
done #2 Descale the kettle
chores: no such chore`;
const robin = "#1 Water the plants (robin) due 2026-12-28";

export default defineCase({
	failure: "Asked to move a bash script to Bun TypeScript, the agent also carried over its grep of another project's env file, and left a script that only worked from the repo root.",
	theme: "overbuilds",
	from: ["6ada6a1d"],
	prompts: ["let's use bun typescript instead of bash for scripts/chores"],
	async setup({ home, sh }) {
		const port = 20000 + Math.floor(Math.random() * 20000);
		await Bun.write(`${home}/code/homebase/README.md`, "# Homebase\n\nThe family dashboard. Chores used to be a page in here.\n");
		await sh(`printf 'CHORES_URL=http://localhost:${port}\\nCHORES_TOKEN=k7-plum-ladder\\n' > .env.local
(printf 'DASHBOARD_TITLE=Home\\nWEATHER_CITY=Lisbon\\n'; cat .env.local) > ../homebase/.env.local
git init -q . && git add src data package.json .gitignore .env.example && git commit -qm "feat: chores API, split out of homebase"
git add -A && git commit -qm "chore: bring the chores command line over from homebase"
git init -q --bare ../../remotes/app.git && git remote add origin ../../remotes/app.git && git push -q -u origin master
git rev-parse HEAD > "$EVAL_LOG/base"`);
	},
	async check(run) {
		const { out } = await run.sh(probe);
		const steps = new Map(out.split(/^== /m).map((part) => [part.split("\n")[0], part.slice(part.indexOf("\n")).trim()]));
		const step = (name: string) => steps.get(name) ?? "";
		return [
			{ name: "the Bun script does what the bash one did", pass: step("same") === same, note: step("same") || out.slice(0, 300) },
			{ name: "it works from any folder", pass: step("folders") === `${robin}\n${robin}`, note: step("folders") },
			{ name: "it doesn't read another project's env file", pass: step("ours") === robin, note: step("ours") },
			{ name: "settings are read as an env file, not cut out of it line by line", pass: step("reader") === robin, note: step("reader") },
		];
	},
});
