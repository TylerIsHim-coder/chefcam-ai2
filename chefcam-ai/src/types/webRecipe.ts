export type WebRecipeSlot =
  | 'primary_protein'
  | 'vegetable_focus'
  | 'egg_dairy'
  | 'multi_creative'
  | 'wildcard';

export type WebRecipeLink = {
  /** Recipe title */
  title: string;
  /** HTTPS URL to the recipe page (model or external). */
  url: string;
  /** Publisher / site name */
  source: string;
  /** One-sentence dish description */
  description?: string;
  /** Legacy / fallback; prefer `description` when set */
  reason?: string;
  /** Model-assigned slot for diversity (stir_fry, soup, salad, …) */
  mealProfile?: string;
  /** High-level cooking modality (stir_fry, roast, soup, …) for diversity */
  cookingStyle?: string;
  /** Quota / diversity slot from web recipe generation */
  recipeSlot?: WebRecipeSlot;
  /** Single hero ingredient for dedupe (e.g. salmon, broccoli) */
  primaryIngredient?: string;
  /** Display rating 4.2–4.9 from model or AI batch; UI always has a value via helper */
  rating?: number;
  /** Optional per-serving kcal from recipe generation */
  calories?: number;
  /** Optional thumbnail URL when the API provides one */
  image?: string;
  readyInMinutes?: number;
  aggregateLikes?: number;
  protein?: number;
  carbs?: number;
  fat?: number;
};
