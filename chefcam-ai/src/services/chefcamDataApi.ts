/**
 * ChefCam persistent user data API (Express + JSON file).
 * Requires EXPO_PUBLIC_CHEFCAM_API_URL; optional EXPO_PUBLIC_CHEFCAM_PROXY_SECRET.
 */

import { chefcamGetJson, chefcamPostJson, chefcamBackendConfigured } from './chefcamApi';
import type { FridgeIngredient } from '../types/fridgeIngredient';
import type { Recipe } from '../types/recipe';
import type { WebRecipeLink } from '../types/webRecipe';
import type { PersistedScan } from '../utils/scanHistoryStorage';
import type { FridgeStreakState } from '../utils/fridgeStreakStorage';

export function chefcamDataBackendConfigured(): boolean {
  return chefcamBackendConfigured();
}

async function parseJson<T>(res: Response): Promise<T> {
  const text = await res.text();
  if (!res.ok) {
    throw new Error(text.slice(0, 240) || `HTTP ${res.status}`);
  }
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error('Invalid JSON from ChefCam API');
  }
}

export type ServerScanIngredient = { name: string; emoji?: string };

export type ServerScan = {
  id: string;
  createdAt: string;
  ingredients: ServerScanIngredient[];
  catalogRecipes: unknown[];
  webRecipes: unknown[];
};

export type NutritionApiResponse = {
  dateKey: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  goal: number;
  history: Record<string, { calories: number }>;
};

export type ProfileApiResponse = {
  profile: { displayName: string | null; calorieGoal: number };
  streak: FridgeStreakState;
  pantryStapleIds: string[];
};

export type FavoriteRecipeRecord = Record<string, unknown> & {
  title?: string;
  url?: string;
  source?: string;
  image?: string;
  rating?: number;
  calories?: number;
};

export function recipeToCatalogPayload(r: Recipe) {
  return {
    id: r.id,
    title: r.title,
    source: r.source,
    url: r.url,
    time: r.time,
    kcal: r.kcal,
    image: r.image,
    tags: r.tags,
    rating: r.rating ?? null,
  };
}

export function webRecipeToPayload(w: WebRecipeLink) {
  return { ...w };
}

export function serverScanToPersisted(s: ServerScan): PersistedScan {
  const ts = new Date(s.createdAt || 0).getTime();
  return {
    ts: Number.isFinite(ts) ? ts : Date.now(),
    ingredients: (s.ingredients || []).map((i) => ({
      name: String(i.name || '')
        .trim()
        .toLowerCase(),
      emoji: typeof i.emoji === 'string' ? i.emoji : undefined,
    })),
  };
}

export async function apiGetProfile(userId: string): Promise<ProfileApiResponse> {
  const res = await chefcamGetJson(`/api/profile/${encodeURIComponent(userId)}`);
  return parseJson<ProfileApiResponse>(res);
}

export async function apiPostProfile(body: {
  userId: string;
  displayName?: string | null;
  calorieGoal?: number;
  pantryStapleIds?: string[];
}): Promise<ProfileApiResponse> {
  const res = await chefcamPostJson('/api/profile', body);
  const j = await parseJson<
    ProfileApiResponse & {
      ok?: boolean;
    }
  >(res);
  return {
    profile: j.profile,
    streak: j.streak,
    pantryStapleIds: j.pantryStapleIds ?? [],
  };
}

export async function apiGetScans(userId: string): Promise<ServerScan[]> {
  const res = await chefcamGetJson(`/api/scans/${encodeURIComponent(userId)}`);
  const j = await parseJson<{ scans: ServerScan[] }>(res);
  return Array.isArray(j.scans) ? j.scans : [];
}

export async function apiPostScan(body: {
  userId: string;
  scanId?: string;
  createdAt?: string;
  ingredients: FridgeIngredient[];
  catalogRecipes: unknown[];
  webRecipes: unknown[];
  streak?: FridgeStreakState;
}): Promise<{ ok: boolean; scan: ServerScan }> {
  const res = await chefcamPostJson('/api/scan/save', body);
  return parseJson(res);
}

export async function apiGetCalories(
  userId: string,
  dateKey: string
): Promise<NutritionApiResponse> {
  const q = new URLSearchParams({ dateKey });
  const res = await chefcamGetJson(
    `/api/calories/${encodeURIComponent(userId)}?${q.toString()}`
  );
  return parseJson<NutritionApiResponse>(res);
}

export async function apiPostCaloriesLog(body: {
  userId: string;
  dateKey: string;
  reset?: boolean;
  calories?: number;
  protein?: number;
  carbs?: number;
  fat?: number;
}): Promise<NutritionApiResponse & { ok?: boolean }> {
  const res = await chefcamPostJson('/api/calories/log', body);
  return parseJson(res);
}

export async function apiGetFavorites(userId: string): Promise<FavoriteRecipeRecord[]> {
  const res = await chefcamGetJson(`/api/favorites/${encodeURIComponent(userId)}`);
  const j = await parseJson<{ favorites: FavoriteRecipeRecord[] }>(res);
  return Array.isArray(j.favorites) ? j.favorites : [];
}

export async function apiPostFavorite(body: {
  userId: string;
  recipe: FavoriteRecipeRecord;
  action?: 'add' | 'remove';
}): Promise<FavoriteRecipeRecord[]> {
  const res = await chefcamPostJson('/api/favorites', body);
  const j = await parseJson<{ ok?: boolean; favorites: FavoriteRecipeRecord[] }>(res);
  return Array.isArray(j.favorites) ? j.favorites : [];
}

export function nutritionToDailyCaloriesHistory(n: NutritionApiResponse): Record<
  string,
  number
> {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(n.history || {})) {
    if (v && typeof v.calories === 'number' && Number.isFinite(v.calories)) {
      out[k] = v.calories;
    }
  }
  if (n.dateKey) {
    out[n.dateKey] = n.calories ?? 0;
  }
  return out;
}
