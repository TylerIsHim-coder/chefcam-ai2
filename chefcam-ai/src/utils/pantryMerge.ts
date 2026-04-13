import { PANTRY_STAPLES } from '../constants/pantryStaples';
import type { FridgeIngredient } from '../types/fridgeIngredient';
import { mergeFridgeIngredients } from './fridgeIngredients';

export function pantryIdsToIngredients(ids: readonly string[]): FridgeIngredient[] {
  const out: FridgeIngredient[] = [];
  const seen = new Set<string>();
  for (const id of ids) {
    const def = PANTRY_STAPLES.find((s) => s.id === id);
    if (!def || seen.has(def.matchTag)) continue;
    seen.add(def.matchTag);
    out.push({ emoji: '', name: def.matchTag });
  }
  return out;
}

export function mergeIngredientsWithPantry(
  fridge: FridgeIngredient[],
  pantryIds: readonly string[]
): FridgeIngredient[] {
  return mergeFridgeIngredients(fridge, pantryIdsToIngredients(pantryIds));
}
