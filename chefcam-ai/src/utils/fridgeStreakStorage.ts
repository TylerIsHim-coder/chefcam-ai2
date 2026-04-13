import AsyncStorage from '@react-native-async-storage/async-storage';
import { getLocalDateKey, getYesterdayDateKey } from './dateKey';

const STREAK_KEY = '@chefcam_fridge_streak_v1';

export type FridgeStreakState = {
  streak: number;
  /** Local date key (YYYY-MM-DD) of the most recent fridge scan used for streak. */
  lastScanDateKey: string;
};

export async function loadFridgeStreak(): Promise<FridgeStreakState> {
  try {
    const raw = await AsyncStorage.getItem(STREAK_KEY);
    if (!raw) return { streak: 0, lastScanDateKey: '' };
    const p = JSON.parse(raw) as unknown;
    if (!p || typeof p !== 'object') return { streak: 0, lastScanDateKey: '' };
    const o = p as Record<string, unknown>;
    const streak = typeof o.streak === 'number' && Number.isFinite(o.streak) ? o.streak : 0;
    const lastScanDateKey =
      typeof o.lastScanDateKey === 'string' ? o.lastScanDateKey : '';
    return { streak: Math.max(0, streak), lastScanDateKey };
  } catch {
    return { streak: 0, lastScanDateKey: '' };
  }
}

async function saveFridgeStreak(s: FridgeStreakState): Promise<void> {
  await AsyncStorage.setItem(STREAK_KEY, JSON.stringify(s));
}

/** Pure streak step after a fridge scan (no AsyncStorage). */
export function bumpFridgeStreak(prev: FridgeStreakState): FridgeStreakState {
  const today = getLocalDateKey();
  if (prev.lastScanDateKey === today) {
    return prev;
  }
  const yesterday = getYesterdayDateKey();
  if (prev.lastScanDateKey === yesterday) {
    return { streak: Math.max(1, prev.streak + 1), lastScanDateKey: today };
  }
  return { streak: 1, lastScanDateKey: today };
}

/** After a completed fridge scan: increment streak rules and persist. */
export async function applyFridgeScanToStreak(): Promise<FridgeStreakState> {
  const prev = await loadFridgeStreak();
  const next = bumpFridgeStreak(prev);
  await saveFridgeStreak(next);
  return next;
}

/** Pill on home: 0 until the first fridge scan of the local day. */
export function displayFridgeStreak(s: FridgeStreakState): number {
  const today = getLocalDateKey();
  return s.lastScanDateKey === today ? s.streak : 0;
}
