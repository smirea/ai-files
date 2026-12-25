import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

export interface Ingredient {
	name: string;
	amount?: number;
	unit?: string;
}

export interface Recipe {
	name: string;
	serves: number;
	ingredients: Ingredient[];
	steps: string[];
}

const DIR = join(import.meta.dir, "../recipes");

export const slugs = () => readdirSync(DIR).filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -5)).sort();

export const loadRecipe = (slug: string): Recipe => JSON.parse(readFileSync(join(DIR, `${slug}.json`), "utf8"));

/** The ingredients for `people` instead of the number the recipe serves. */
export const scaled = (recipe: Recipe, people: number): Ingredient[] =>
	recipe.ingredients.map((i) => (i.amount ? { ...i, amount: Math.round((i.amount * people * 10) / recipe.serves) / 10 } : i));
