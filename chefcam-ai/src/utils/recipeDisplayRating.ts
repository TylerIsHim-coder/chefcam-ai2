import type { Recipe } from '../types/recipe';
import type { WebRecipeLink } from '../types/webRecipe';

/**
 * Stable 4.2–4.9 rating from URL + title when no model/URL rating exists.
 */
export function syntheticPopularityRating(url: string, title: string): number {
  const s = `${url}\0${title}`;
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  const idx = h % 8;
  return Math.round((4.2 + idx * 0.1) * 10) / 10;
}

export function getRecipeCardRating(recipe: Pick<Recipe, 'url' | 'title' | 'rating'>): number {
  if (recipe.rating != null && Number.isFinite(recipe.rating)) {
    return clampDisplayRating(recipe.rating);
  }
  return syntheticPopularityRating(recipe.url, recipe.title);
}

export function getWebRecipeCardRating(
  link: Pick<WebRecipeLink, 'url' | 'title' | 'rating' | 'aggregateLikes'>
): number {
  if (link.rating != null && Number.isFinite(link.rating)) {
    return clampDisplayRating(link.rating);
  }
  if (link.aggregateLikes != null && Number.isFinite(link.aggregateLikes)) {
    return aggregateLikesToDisplayRating(link.aggregateLikes);
  }
  return syntheticPopularityRating(link.url, link.title);
}

export function clampDisplayRating(n: number): number {
  if (!Number.isFinite(n)) return 4.5;
  const r = Math.round(n * 10) / 10;
  return Math.min(4.9, Math.max(4.2, r));
}

/** Map aggregate likes → 4.2–4.9 stars when present on a link. */
export function aggregateLikesToDisplayRating(likes: number): number {
  const l = Math.max(0, Number.isFinite(likes) ? likes : 0);
  const t = Math.min(1, Math.log10(l + 1) / 3.5);
  return clampDisplayRating(4.2 + t * 0.7);
}
