import AsyncStorage from '@react-native-async-storage/async-storage';

const DAILY_CAL_HISTORY_KEY = '@chefcam_daily_calories_history_v1';
const MAX_KEYS = 150;

export async function loadDailyCalorieHistory(): Promise<Record<string, number>> {
  try {
    const raw = await AsyncStorage.getItem(DAILY_CAL_HISTORY_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === 'number' && Number.isFinite(v) && v >= 0) {
        out[k] = Math.round(v);
      }
    }
    return out;
  } catch {
    return {};
  }
}

function pruneHistory(map: Record<string, number>): Record<string, number> {
  const keys = Object.keys(map).sort();
  if (keys.length <= MAX_KEYS) return map;
  const drop = keys.length - MAX_KEYS;
  const next = { ...map };
  for (let i = 0; i < drop; i++) {
    delete next[keys[i]];
  }
  return next;
}

/** Merge one or more date keys (YYYY-MM-DD) into persisted history (calories eaten that day). */
export async function mergeDailyCalorieHistory(
  updates: Record<string, number>
): Promise<Record<string, number>> {
  const current = await loadDailyCalorieHistory();
  const merged = { ...current };
  for (const [k, v] of Object.entries(updates)) {
    if (typeof v === 'number' && Number.isFinite(v) && v >= 0) {
      merged[k] = Math.round(v);
    }
  }
  const pruned = pruneHistory(merged);
  await AsyncStorage.setItem(DAILY_CAL_HISTORY_KEY, JSON.stringify(pruned));
  return pruned;
}
