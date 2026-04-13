import type { FridgeIngredient } from '../types/fridgeIngredient';

/** Substrings for coarse classification (scan names are already lowercased). */
const MEAT_FISH_PROTEIN = [
  'salmon',
  'tuna',
  'cod',
  'halibut',
  'trout',
  'fish',
  'shrimp',
  'prawn',
  'crab',
  'lobster',
  'scallop',
  'mussel',
  'clam',
  'oyster',
  'beef',
  'steak',
  'brisket',
  'ribeye',
  'tenderloin',
  'filet',
  'fillet',
  'ground beef',
  'pork',
  'bacon',
  'ham',
  'sausage',
  'chorizo',
  'lamb',
  'chicken',
  'turkey',
  'duck',
  'tofu',
  'tempeh',
  'seitan',
  'protein',
];

const VEG_HINTS = [
  'broccoli',
  'cauliflower',
  'carrot',
  'onion',
  'garlic',
  'pepper',
  'bell pepper',
  'zucchini',
  'squash',
  'spinach',
  'kale',
  'lettuce',
  'arugula',
  'cabbage',
  'celery',
  'tomato',
  'mushroom',
  'potato',
  'sweet potato',
  'asparagus',
  'green bean',
  'pea',
  'corn',
  'apple',
  'orange',
  'lemon',
  'lime',
  'berry',
  'strawberr',
  'blueberr',
  'avocado',
  'cucumber',
  'radish',
  'beet',
  'artichoke',
  'eggplant',
  'aubergine',
  'chard',
  'collard',
  'herb',
  'cilantro',
  'parsley',
  'basil',
  'ginger',
  'fruit',
  'vegetable',
  'organic baby',
  'baby broccoli',
];

const EGG_DAIRY_HINTS = [
  'milk',
  'cream',
  'half and half',
  'yogurt',
  'cheese',
  'butter',
  'ricotta',
  'mozzarella',
  'cheddar',
  'parmesan',
  'feta',
  'cottage cheese',
  'sour cream',
  'creme fraiche',
  'egg',
  'whipping cream',
  'heavy cream',
];

export type ScanBuckets = {
  proteins: string[];
  vegetables: string[];
  eggDairy: string[];
  /** Best single protein token for "primary protein" slot recipes */
  primaryProtein: string | null;
  /** True if any scanned protein line suggests salmon */
  hasSalmon: boolean;
  /** True if heuristic found at least one protein */
  hasProtein: boolean;
  /** True if heuristic found egg/dairy */
  hasEggDairy: boolean;
};

function nameMatchesAny(name: string, hints: readonly string[]): boolean {
  return hints.some((h) => name.includes(h));
}

/** Longest matching meat/fish/tofu scan line wins; else first scan line containing "egg". */
function pickPrimaryProtein(names: readonly string[]): string | null {
  let bestLine: string | null = null;
  let bestLen = 0;
  for (const raw of names) {
    const name = raw.trim().toLowerCase();
    if (!name) continue;
    for (const h of MEAT_FISH_PROTEIN) {
      if (name.includes(h) && h.length >= bestLen) {
        bestLen = h.length;
        bestLine = name;
      }
    }
  }
  if (bestLine) return bestLine;
  for (const n of names) {
    if (n.includes('egg')) return n;
  }
  return null;
}

export function bucketScanIngredients(ingredients: FridgeIngredient[]): ScanBuckets {
  const names = ingredients
    .map((i) => i.name.trim().toLowerCase())
    .filter(Boolean);

  const proteins: string[] = [];
  const vegetables: string[] = [];
  const eggDairy: string[] = [];
  const seen = new Set<string>();

  for (const name of names) {
    if (seen.has(name)) continue;
    const isEggLine = name.includes('egg');
    const isDairyLine =
      nameMatchesAny(name, EGG_DAIRY_HINTS) &&
      (name.includes('milk') ||
        name.includes('cream') ||
        name.includes('cheese') ||
        name.includes('yogurt') ||
        name.includes('butter') ||
        name.includes('ricotta') ||
        name.includes('mozzarella') ||
        name.includes('cheddar') ||
        name.includes('parmesan') ||
        name.includes('feta') ||
        name.includes('cottage'));

    if (isEggLine || isDairyLine) {
      eggDairy.push(name);
      seen.add(name);
      continue;
    }
    if (nameMatchesAny(name, MEAT_FISH_PROTEIN)) {
      proteins.push(name);
      seen.add(name);
      continue;
    }
    if (nameMatchesAny(name, VEG_HINTS)) {
      vegetables.push(name);
      seen.add(name);
    }
  }

  const hasSalmon = names.some((n) => n.includes('salmon'));
  const primaryProtein = pickPrimaryProtein(names);
  const hasProtein = proteins.length > 0 || names.some((n) => n.includes('egg'));

  return {
    proteins,
    vegetables,
    eggDairy,
    primaryProtein,
    hasSalmon,
    hasProtein,
    hasEggDairy: eggDairy.length > 0,
  };
}

/** True when client heuristics picked a meat / fish / tofu line as primary (not eggs-only). */
export function primaryProteinIsMeatFishTofu(b: ScanBuckets): boolean {
  if (!b.primaryProtein) return false;
  return nameMatchesAny(b.primaryProtein.trim().toLowerCase(), MEAT_FISH_PROTEIN);
}

/**
 * Curated food tokens for publisher site-search fallback (never pass raw vision noise like
 * "beer bottles" into search queries).
 */
export function foodScanQueryTokensFromBuckets(b: ScanBuckets): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const push = (raw: string) => {
    const t = raw.trim().toLowerCase();
    if (t.length < 2 || seen.has(t)) return;
    seen.add(t);
    out.push(t);
  };
  if (b.primaryProtein) push(b.primaryProtein);
  for (const p of b.proteins) push(p);
  for (const v of b.vegetables) push(v);
  for (const e of b.eggDairy) push(e);
  return out.slice(0, 10);
}
