/**
 * 1–10 health score from macro balance + simple ingredient heuristics.
 * Ratios are unchanged when all macros scale by the same serving factor.
 */

const WHOLE_FOOD_HINTS = [
  'broccoli',
  'salmon',
  'spinach',
  'quinoa',
  'kale',
  'lentil',
  'chickpea',
  'bean',
  'tomato',
  'garlic',
  'onion',
  'herb',
  'parsley',
  'cilantro',
  'sweet potato',
  'carrot',
  'zucchini',
  'mushroom',
  'asparagus',
  'avocado',
  'berry',
  'blueberr',
  'strawberr',
  'oats',
  'yogurt',
  'greek yogurt',
  'egg',
  'chicken breast',
  'turkey',
  'fish',
  'tuna',
  'shrimp',
  'tofu',
  'tempeh',
  'brown rice',
  'wild rice',
  'olive oil',
  'lemon',
  'lime',
  'ginger',
  'cinnamon',
  'walnut',
  'almond',
  'seed',
  'flax',
  'chia',
];

const NEGATIVE_HINTS = [
  'fried',
  'deep fried',
  'batter',
  'corn syrup',
  'high fructose',
  'hydrogenated',
  'shortening',
  'marshmallow',
  'frosting',
  'candy',
  'processed cheese',
  'spam',
  'nugget',
];

export function computeRecipeHealthScore(
  proteinG: number | null,
  carbsG: number | null,
  fatG: number | null,
  ingredients: readonly string[]
): number {
  const p = Math.max(0, proteinG ?? 0);
  const c = Math.max(0, carbsG ?? 0);
  const f = Math.max(0, fatG ?? 0);
  const energy = p * 4 + c * 4 + f * 9;

  let score = 4;

  if (energy > 50) {
    const pShare = (p * 4) / energy;
    const cShare = (c * 4) / energy;
    const fShare = (f * 9) / energy;

    if (pShare >= 0.22 && pShare <= 0.38) score += 2;
    else if (pShare >= 0.14) score += 1.2;
    else if (pShare >= 0.08) score += 0.5;

    if (cShare >= 0.22 && cShare <= 0.52) score += 1.2;
    else if (cShare <= 0.62) score += 0.5;

    if (fShare <= 0.38) score += 1.3;
    else if (fShare <= 0.48) score += 0.6;
    else score -= 0.3;
  } else {
    score += 1;
  }

  const blob = ingredients.map((x) => x.toLowerCase()).join('\n');
  for (const h of WHOLE_FOOD_HINTS) {
    if (blob.includes(h)) score += 0.28;
  }
  for (const n of NEGATIVE_HINTS) {
    if (blob.includes(n)) score -= 0.75;
  }

  if (ingredients.length >= 5) score += 0.4;
  if (ingredients.length >= 10) score += 0.35;

  return Math.max(1, Math.min(10, Math.round(score)));
}

export function fallbackIngredientChipsFromTitle(title: string): string[] {
  const t = title.trim();
  if (!t) return [];
  const chunks = t
    .split(/\s+with\s+|,\s+|\s+and\s+|\s*\+\s*/i)
    .map((s) => s.trim())
    .filter((s) => s.length >= 3 && s.length <= 48);
  const out: string[] = [];
  const seen = new Set<string>();
  for (const x of chunks) {
    const k = x.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(x);
    if (out.length >= 14) break;
  }
  return out;
}
