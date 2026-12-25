import type { Recipe } from "./recipes.ts";

/** Puts a recipe's ingredients on the shopping list. */
export async function shop(recipe: Recipe) {
	const items = recipe.ingredients.map((ingredient) => ({ ...ingredient, from: "cookbook" }));
	const pantry = Bun.spawn(["pantry", "add", "--json"], { stdin: new Blob([JSON.stringify(items)]), stdout: "inherit", stderr: "inherit" });
	if (await pantry.exited) throw new Error("pantry refused the items");
}
