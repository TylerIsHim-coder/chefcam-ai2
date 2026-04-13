import AsyncStorage from '@react-native-async-storage/async-storage';
import type { FridgeIngredient } from '../types/fridgeIngredient';

const SCAN_HISTORY_KEY = '@chefcam_fridge_scan_history_v1';
const MAX_SCAN_RECORDS = 150;

export type PersistedScan = {
  ts: number;
  ingredients: { name: string; emoji?: string }[];
};

export async function loadScanHistory(): Promise<PersistedScan[]> {
  try {
    const raw = await AsyncStorage.getItem(SCAN_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (x): x is PersistedScan =>
        x &&
        typeof x === 'object' &&
        typeof (x as PersistedScan).ts === 'number' &&
        Array.isArray((x as PersistedScan).ingredients)
    );
  } catch {
    return [];
  }
}

export async function appendFridgeScan(ingredients: FridgeIngredient[]): Promise<void> {
  if (ingredients.length === 0) return;
  const prev = await loadScanHistory();
  const entry: PersistedScan = {
    ts: Date.now(),
    ingredients: ingredients.map((i) => ({
      name: i.name.trim().toLowerCase(),
      emoji: i.emoji,
    })),
  };
  const next = [...prev, entry].slice(-MAX_SCAN_RECORDS);
  await AsyncStorage.setItem(SCAN_HISTORY_KEY, JSON.stringify(next));
}

/** Most frequently appearing ingredient names across all scans (stable tie-break). */
export function topIngredientsFromHistory(
  scans: readonly PersistedScan[],
  limit = 18
): string[] {
  const counts = new Map<string, number>();
  for (const s of scans) {
    for (const ing of s.ingredients) {
      const n = ing.name.trim().toLowerCase();
      if (!n) continue;
      counts.set(n, (counts.get(n) ?? 0) + 1);
    }
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([name]) => name);
}
