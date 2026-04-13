import type { FridgeIngredient } from '../types/fridgeIngredient';

const GENERIC_INGREDIENT_EMOJI = '🥘';

/**
 * Split comma/semicolon/newline-separated food names into fridge rows (no network).
 * Names are normalized to lowercase for dedupe; emoji is a simple generic badge.
 */
export function parseIngredientNamesLocal(raw: string): FridgeIngredient[] {
  const parts = raw
    .split(/[,;\n]+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 2);
  const out: FridgeIngredient[] = [];
  const seen = new Set<string>();
  for (const p of parts) {
    const name = p.toLowerCase().replace(/\s+/g, ' ').slice(0, 120);
    if (seen.has(name)) continue;
    seen.add(name);
    out.push({ name, emoji: GENERIC_INGREDIENT_EMOJI });
  }
  return out;
}

export function mergeFridgeIngredients(
  existing: FridgeIngredient[],
  added: FridgeIngredient[]
): FridgeIngredient[] {
  const seen = new Set(existing.map((x) => x.name));
  const out = [...existing];
  for (const a of added) {
    if (seen.has(a.name)) continue;
    seen.add(a.name);
    out.push(a);
  }
  return out.sort((x, y) => x.name.localeCompare(y.name));
}

export function titleCaseWords(s: string): string {
  return s
    .split(/\s+/)
    .map((w) => (w.length ? w[0].toUpperCase() + w.slice(1).toLowerCase() : ''))
    .join(' ');
}
