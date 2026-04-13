import { RECIPE_CATALOG } from '../data/recipes';
import type { FridgeIngredient } from '../types/fridgeIngredient';
import type { Recipe } from '../types/recipe';

function scoreRecipe(detected: Set<string>, recipe: Recipe): number {
  let score = 0;
  for (const tag of recipe.tags) {
    if (detected.has(tag)) score += 1;
  }
  return score;
}

export function matchRecipesFromIngredients(ingredients: FridgeIngredient[]): Recipe[] {
  const normalized = ingredients
    .map((it) => it.name.trim().toLowerCase())
    .filter(Boolean);
  const detected = new Set(normalized);

  const scored = RECIPE_CATALOG.map((recipe) => ({
    recipe,
    score: scoreRecipe(detected, recipe),
  }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score);

  if (scored.length > 0) {
    return scored.map((x) => x.recipe);
  }

  return [...RECIPE_CATALOG].slice(0, 4);
}
