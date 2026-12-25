import { loadRecipe, scaled, slugs } from "./recipes.ts";

const [command = "list", slug, people] = process.argv.slice(2);

if (command === "list") console.log(slugs().join("\n"));
else if (command === "show" && slug) {
	const recipe = loadRecipe(slug);
	const count = Number(people ?? recipe.serves);
	console.log(`${recipe.name}, for ${count}\n`);
	for (const { name, amount, unit } of scaled(recipe, count)) console.log(`- ${[amount, unit, name].filter(Boolean).join(" ")}`);
	console.log(`\n${recipe.steps.join("\n")}`);
} else {
	console.error("usage: cookbook [list | show <recipe> [people]]");
	process.exit(1);
}
