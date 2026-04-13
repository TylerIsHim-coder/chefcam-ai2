import AsyncStorage from '@react-native-async-storage/async-storage';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import { PANTRY_STAPLES } from '../constants/pantryStaples';
import { RECIPE_CATALOG } from '../data/recipes';
import {
  apiGetCalories,
  apiGetFavorites,
  apiGetProfile,
  apiGetScans,
  apiPostCaloriesLog,
  apiPostFavorite,
  apiPostProfile,
  apiPostScan,
  chefcamDataBackendConfigured,
  nutritionToDailyCaloriesHistory,
  recipeToCatalogPayload,
  serverScanToPersisted,
  webRecipeToPayload,
  type FavoriteRecipeRecord,
  type NutritionApiResponse,
  type ProfileApiResponse,
} from '../services/chefcamDataApi';
import { ensureDeviceUserId } from '../services/deviceUserId';
import { fetchSuggestedRecipesFromCommonIngredients } from '../services/suggestedRecipesAi';
import type { FridgeIngredient } from '../types/fridgeIngredient';
import type { Recipe } from '../types/recipe';
import type { WebRecipeLink } from '../types/webRecipe';
import { getLocalDateKey } from '../utils/dateKey';
import {
  applyFridgeScanToStreak,
  bumpFridgeStreak,
  displayFridgeStreak,
  loadFridgeStreak,
  type FridgeStreakState,
} from '../utils/fridgeStreakStorage';
import { macroGoalsFromCalorieGoal } from '../utils/macroGoals';
import {
  loadDailyCalorieHistory,
  mergeDailyCalorieHistory,
} from '../utils/dailyCalorieHistoryStorage';
import {
  appendFridgeScan,
  loadScanHistory,
  topIngredientsFromHistory,
  type PersistedScan,
} from '../utils/scanHistoryStorage';
import * as Crypto from 'expo-crypto';
import { useAuth } from './AuthContext';

/** Fixed daily calorie target for the home ring (Profile goal UI removed). */
export const DAILY_CALORIE_GOAL = 750;

const NUTRITION_KEY = '@chefcam_nutrition_day';
const PANTRY_STAPLES_KEY = '@chefcam_pantry_staples_v1';

type PersistedNutrition = {
  dateKey: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
};

type NutritionPatch = {
  calories?: number;
  protein?: number;
  carbs?: number;
  fat?: number;
};

type AppContextValue = {
  /** Stable device id for ChefCam data API when backend URL is set. */
  deviceUserId: string | null;
  /** True after first successful remote hydration (or immediately when remote is off). */
  dataReady: boolean;
  /** Name stored on ChefCam server (separate from Supabase). */
  appDisplayName: string | null;
  saveAppProfile: (patch: {
    displayName?: string | null;
    calorieGoal?: number;
  }) => Promise<void>;
  /** Saved web/catalog recipes from server. */
  favoriteRecipes: FavoriteRecipeRecord[];
  toggleFavoriteRecipe: (recipe: FavoriteRecipeRecord, action: 'add' | 'remove') => Promise<void>;
  favoriteKeyForUrl: (url: string) => boolean;
  /** Home streak pill: 0 until first fridge scan of the local day, then stored streak. */
  streak: number;
  caloriesToday: number;
  calorieGoal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  proteinGoalG: number;
  carbsGoalG: number;
  fatGoalG: number;
  recentRecipes: Recipe[];
  lastDetectedIngredients: FridgeIngredient[];
  pantryStapleIds: string[];
  savePantryStaples: (ids: readonly string[]) => void;
  webRecipeLinks: WebRecipeLink[];
  /** Replace web recipe cards without re-running a full scan (e.g. progressive recipe search). */
  setWebRecipeLinks: (links: WebRecipeLink[]) => void;
  /** Personalized home suggestions from scan history + OpenAI. */
  suggestedRecipes: Recipe[];
  suggestedRecipesLoading: boolean;
  /** True once any fridge scan has been saved locally. */
  hasFridgeScanHistory: boolean;
  setScanResults: (
    ingredients: FridgeIngredient[],
    recipes: Recipe[],
    webLinks?: WebRecipeLink[]
  ) => void;
  addNutrition: (patch: NutritionPatch) => void;
  /** Clear today’s logged calories and macros (device + UI). */
  resetTodayNutrition: () => void;
  /** Calories eaten per calendar day (YYYY-MM-DD), excluding live “today” (use caloriesToday). */
  dailyCaloriesHistory: Record<string, number>;
};

const AppContext = createContext<AppContextValue | null>(null);

function formatHydrateError(e: unknown): string {
  if (e instanceof Error) return `${e.name}: ${e.message}`;
  if (typeof e === 'string') return e;
  try {
    return JSON.stringify(e);
  } catch {
    return String(e);
  }
}

async function hydrateGuard<T>(label: string, fn: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    console.warn(`[ChefCam] hydrate ${label} failed: ${formatHydrateError(e)}`);
    return fallback;
  }
}

const EMPTY_REMOTE_PROFILE: ProfileApiResponse = {
  profile: { displayName: null, calorieGoal: DAILY_CALORIE_GOAL },
  streak: { streak: 0, lastScanDateKey: '' },
  pantryStapleIds: [],
};

function emptyRemoteNutrition(todayKey: string): NutritionApiResponse {
  return {
    dateKey: todayKey,
    calories: 0,
    protein: 0,
    carbs: 0,
    fat: 0,
    goal: DAILY_CALORIE_GOAL,
    history: {},
  };
}

function defaultPersisted(todayKey: string): PersistedNutrition {
  return {
    dateKey: todayKey,
    calories: 0,
    protein: 0,
    carbs: 0,
    fat: 0,
  };
}

async function refreshSuggestedFromHistory(
  setRecipes: (r: Recipe[]) => void,
  setLoading: (b: boolean) => void,
  historyOverride?: readonly PersistedScan[]
): Promise<void> {
  const history =
    historyOverride != null ? [...historyOverride] : await loadScanHistory();
  if (history.length === 0) {
    setRecipes([]);
    setLoading(false);
    return;
  }
  setLoading(true);
  try {
    const top = topIngredientsFromHistory(history, 18);
    const sug =
      top.length > 0 ? await fetchSuggestedRecipesFromCommonIngredients(top) : [];
    setRecipes(sug);
  } catch {
    setRecipes([]);
  } finally {
    setLoading(false);
  }
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const { session } = useAuth();
  const remote = chefcamDataBackendConfigured();
  const [deviceUserId, setDeviceUserId] = useState<string | null>(null);
  const [remoteHydrateDone, setRemoteHydrateDone] = useState(!remote);
  const [appDisplayName, setAppDisplayName] = useState<string | null>(null);
  const [serverCalorieGoal, setServerCalorieGoal] = useState(DAILY_CALORIE_GOAL);
  const [favoriteRecipes, setFavoriteRecipes] = useState<FavoriteRecipeRecord[]>([]);

  const [streakState, setStreakState] = useState<FridgeStreakState>({
    streak: 0,
    lastScanDateKey: '',
  });
  const streakRef = useRef(streakState);
  streakRef.current = streakState;

  const [caloriesToday, setCaloriesToday] = useState(0);
  const [proteinG, setProteinG] = useState(0);
  const [carbsG, setCarbsG] = useState(0);
  const [fatG, setFatG] = useState(0);
  const [recentRecipes, setRecentRecipes] = useState<Recipe[]>(
    () => RECIPE_CATALOG.slice(0, 5)
  );
  const [lastDetectedIngredients, setLastDetectedIngredients] = useState<
    FridgeIngredient[]
  >([]);
  const [pantryStapleIds, setPantryStapleIds] = useState<string[]>([]);
  const [webRecipeLinks, setWebRecipeLinks] = useState<WebRecipeLink[]>([]);
  const [suggestedRecipes, setSuggestedRecipes] = useState<Recipe[]>([]);
  const [suggestedRecipesLoading, setSuggestedRecipesLoading] = useState(false);
  const [hasFridgeScanHistory, setHasFridgeScanHistory] = useState(false);
  const [dailyCaloriesHistory, setDailyCaloriesHistory] = useState<
    Record<string, number>
  >({});

  const dataReady = !remote || (deviceUserId != null && remoteHydrateDone);
  const calorieGoal = remote ? serverCalorieGoal : DAILY_CALORIE_GOAL;
  const { protein: proteinGoalG, carbs: carbsGoalG, fat: fatGoalG } = useMemo(
    () => macroGoalsFromCalorieGoal(calorieGoal),
    [calorieGoal]
  );

  const streak = useMemo(() => displayFridgeStreak(streakState), [streakState]);

  useEffect(() => {
    void ensureDeviceUserId().then(setDeviceUserId);
  }, []);

  const applyPersisted = useCallback((p: PersistedNutrition) => {
    setCaloriesToday(p.calories);
    setProteinG(p.protein);
    setCarbsG(p.carbs);
    setFatG(p.fat);
  }, []);

  const applyFromNutritionApi = useCallback((n: NutritionApiResponse) => {
    setCaloriesToday(n.calories ?? 0);
    setProteinG(n.protein ?? 0);
    setCarbsG(n.carbs ?? 0);
    setFatG(n.fat ?? 0);
    setDailyCaloriesHistory(nutritionToDailyCaloriesHistory(n));
    setServerCalorieGoal(
      typeof n.goal === 'number' && Number.isFinite(n.goal) ? n.goal : DAILY_CALORIE_GOAL
    );
  }, []);

  const loadOrRollNutrition = useCallback(async () => {
    const todayKey = getLocalDateKey();
    if (remote) {
      if (deviceUserId) {
        try {
          const n = await apiGetCalories(deviceUserId, todayKey);
          applyFromNutritionApi(n);
        } catch (e) {
          console.warn(
            '[ChefCam] apiGetCalories failed:',
            formatHydrateError(e)
          );
        }
      }
      return;
    }

    try {
      const raw = await AsyncStorage.getItem(NUTRITION_KEY);
      let parsed: PersistedNutrition | null = raw
        ? (JSON.parse(raw) as PersistedNutrition)
        : null;

      if (parsed && parsed.dateKey !== todayKey) {
        await mergeDailyCalorieHistory({ [parsed.dateKey]: parsed.calories });
        parsed = defaultPersisted(todayKey);
        await AsyncStorage.setItem(NUTRITION_KEY, JSON.stringify(parsed));
      } else if (!parsed) {
        parsed = defaultPersisted(todayKey);
        await AsyncStorage.setItem(NUTRITION_KEY, JSON.stringify(parsed));
      }

      applyPersisted(parsed);
      setDailyCaloriesHistory(await loadDailyCalorieHistory());
    } catch {
      const fallback = defaultPersisted(todayKey);
      applyPersisted(fallback);
      try {
        await AsyncStorage.setItem(NUTRITION_KEY, JSON.stringify(fallback));
      } catch {
        /* ignore */
      }
      setDailyCaloriesHistory(await loadDailyCalorieHistory());
    }
  }, [applyPersisted, applyFromNutritionApi, remote, deviceUserId]);

  useEffect(() => {
    void loadOrRollNutrition();
  }, [loadOrRollNutrition]);

  useEffect(() => {
    const id = setInterval(() => {
      void loadOrRollNutrition();
    }, 60_000);
    return () => clearInterval(id);
  }, [loadOrRollNutrition]);

  /** Load profile, scans, nutrition, favorites from server (device-scoped user id). */
  useEffect(() => {
    if (!remote || !deviceUserId) return;
    let cancelled = false;
    void (async () => {
      try {
        const todayKey = getLocalDateKey();
        const [prof, scans, favs, cal] = await Promise.all([
          hydrateGuard('profile', () => apiGetProfile(deviceUserId), EMPTY_REMOTE_PROFILE),
          hydrateGuard('scans', () => apiGetScans(deviceUserId), []),
          hydrateGuard('favorites', () => apiGetFavorites(deviceUserId), []),
          hydrateGuard(
            'calories',
            () => apiGetCalories(deviceUserId, todayKey),
            emptyRemoteNutrition(todayKey)
          ),
        ]);
        if (cancelled) return;
        setStreakState(prof.streak);
        setAppDisplayName(prof.profile.displayName ?? null);
        setServerCalorieGoal(prof.profile.calorieGoal ?? DAILY_CALORIE_GOAL);
        setPantryStapleIds(prof.pantryStapleIds ?? []);
        setFavoriteRecipes(favs);
        applyFromNutritionApi(cal);
        const persisted = scans.map(serverScanToPersisted);
        setHasFridgeScanHistory(persisted.length > 0);
        try {
          await refreshSuggestedFromHistory(
            (r) => {
              if (!cancelled) setSuggestedRecipes(r);
            },
            (b) => {
              if (!cancelled) setSuggestedRecipesLoading(b);
            },
            persisted
          );
        } catch (e) {
          console.warn(
            `[ChefCam] hydrate suggested recipes failed: ${formatHydrateError(e)}`
          );
          if (!cancelled) {
            setSuggestedRecipes([]);
            setSuggestedRecipesLoading(false);
          }
        }
      } catch (e) {
        console.warn(`[ChefCam] hydrate unexpected error: ${formatHydrateError(e)}`);
        if (!cancelled) {
          setStreakState({ streak: 0, lastScanDateKey: '' });
          setAppDisplayName(null);
          setServerCalorieGoal(DAILY_CALORIE_GOAL);
          setPantryStapleIds([]);
          setFavoriteRecipes([]);
          applyFromNutritionApi(emptyRemoteNutrition(getLocalDateKey()));
          setHasFridgeScanHistory(false);
          setSuggestedRecipes([]);
          setSuggestedRecipesLoading(false);
        }
      } finally {
        if (!cancelled) setRemoteHydrateDone(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [remote, deviceUserId, applyFromNutritionApi]);

  useEffect(() => {
    if (remote) return;
    if (!session) {
      setStreakState({ streak: 0, lastScanDateKey: '' });
      setSuggestedRecipes([]);
      setHasFridgeScanHistory(false);
      return;
    }
    let cancelled = false;
    void (async () => {
      const [streakLoaded, history] = await Promise.all([loadFridgeStreak(), loadScanHistory()]);
      if (cancelled) return;
      setStreakState(streakLoaded);
      setHasFridgeScanHistory(history.length > 0);
      await refreshSuggestedFromHistory(
        (r) => {
          if (!cancelled) setSuggestedRecipes(r);
        },
        (b) => {
          if (!cancelled) setSuggestedRecipesLoading(b);
        }
      );
    })();
    return () => {
      cancelled = true;
    };
  }, [session, remote]);

  const loadPantry = useCallback(async () => {
    try {
      const raw = await AsyncStorage.getItem(PANTRY_STAPLES_KEY);
      if (!raw) {
        setPantryStapleIds([]);
        return;
      }
      const parsed = JSON.parse(raw) as unknown;
      if (!Array.isArray(parsed)) {
        setPantryStapleIds([]);
        return;
      }
      const ids = parsed.filter((x): x is string => typeof x === 'string');
      setPantryStapleIds(ids);
    } catch {
      setPantryStapleIds([]);
    }
  }, []);

  useEffect(() => {
    if (remote) return;
    if (!session) {
      setPantryStapleIds([]);
      return;
    }
    void loadPantry();
  }, [session, remote, loadPantry]);

  const savePantryStaples = useCallback(
    (ids: readonly string[]) => {
      const valid = new Set(PANTRY_STAPLES.map((s) => s.id));
      const next = [...new Set(ids.filter((id) => valid.has(id)))].sort();
      setPantryStapleIds(next);
      if (remote && deviceUserId) {
        void apiPostProfile({ userId: deviceUserId, pantryStapleIds: next }).catch((e) =>
          console.warn('[ChefCam] pantry sync', e)
        );
      } else if (session) {
        void AsyncStorage.setItem(PANTRY_STAPLES_KEY, JSON.stringify(next));
      }
    },
    [session, remote, deviceUserId]
  );

  const saveAppProfile = useCallback(
    async (patch: { displayName?: string | null; calorieGoal?: number }) => {
      if (!remote || !deviceUserId) return;
      const res = await apiPostProfile({ userId: deviceUserId, ...patch });
      setAppDisplayName(res.profile.displayName ?? null);
      setServerCalorieGoal(res.profile.calorieGoal ?? DAILY_CALORIE_GOAL);
    },
    [remote, deviceUserId]
  );

  const toggleFavoriteRecipe = useCallback(
    async (recipe: FavoriteRecipeRecord, action: 'add' | 'remove') => {
      if (!remote || !deviceUserId) return;
      try {
        const next = await apiPostFavorite({ userId: deviceUserId, recipe, action });
        setFavoriteRecipes(next);
      } catch (e) {
        console.warn('[ChefCam] favorite', e);
      }
    },
    [remote, deviceUserId]
  );

  const favoriteKeyForUrl = useCallback(
    (url: string) =>
      favoriteRecipes.some((f) => typeof f.url === 'string' && f.url === url),
    [favoriteRecipes]
  );

  useEffect(() => {
    const onChange = (s: AppStateStatus) => {
      if (s === 'active') {
        void loadOrRollNutrition();
        if (remote && deviceUserId) {
          void apiGetProfile(deviceUserId)
            .then((p) => setStreakState(p.streak))
            .catch(() => {});
        } else if (session) {
          void loadFridgeStreak().then(setStreakState);
        }
      }
    };
    const sub = AppState.addEventListener('change', onChange);
    return () => sub.remove();
  }, [session, remote, deviceUserId, loadOrRollNutrition]);

  const setWebRecipeLinksOnly = useCallback((links: WebRecipeLink[]) => {
    setWebRecipeLinks(links);
  }, []);

  const setScanResults = useCallback(
    (ingredients: FridgeIngredient[], recipes: Recipe[], webLinks?: WebRecipeLink[]) => {
      setLastDetectedIngredients(ingredients);
      if (ingredients.length > 0) {
        setHasFridgeScanHistory(true);
        setSuggestedRecipesLoading(true);
      }
      setWebRecipeLinks(webLinks ?? []);
      setRecentRecipes((prev) => {
        const ids = new Set(recipes.map((r) => r.id));
        const rest = prev.filter((r) => !ids.has(r.id));
        return [...recipes, ...rest].slice(0, 15);
      });

      void (async () => {
        if (remote && deviceUserId) {
          const nextStreak = bumpFridgeStreak(streakRef.current);
          setStreakState(nextStreak);
          try {
            await apiPostScan({
              userId: deviceUserId,
              scanId: Crypto.randomUUID(),
              createdAt: new Date().toISOString(),
              ingredients,
              catalogRecipes: recipes.map(recipeToCatalogPayload),
              webRecipes: (webLinks ?? []).map(webRecipeToPayload),
              streak: nextStreak,
            });
            const scans = await apiGetScans(deviceUserId);
            const persisted = scans.map(serverScanToPersisted);
            setHasFridgeScanHistory(persisted.length > 0);
            await refreshSuggestedFromHistory(
              setSuggestedRecipes,
              setSuggestedRecipesLoading,
              persisted
            );
          } catch (e) {
            console.warn('[ChefCam] save scan', e);
          } finally {
            setSuggestedRecipesLoading(false);
          }
          return;
        }

        await appendFridgeScan(ingredients);
        const nextStreak = await applyFridgeScanToStreak();
        setStreakState(nextStreak);
        await refreshSuggestedFromHistory(setSuggestedRecipes, setSuggestedRecipesLoading);
      })();
    },
    [remote, deviceUserId]
  );

  const addNutrition = useCallback(
    (patch: NutritionPatch) => {
      const todayKey = getLocalDateKey();
      void (async () => {
        if (remote && deviceUserId) {
          try {
            const n = await apiPostCaloriesLog({
              userId: deviceUserId,
              dateKey: todayKey,
              calories: patch.calories ?? 0,
              protein: patch.protein ?? 0,
              carbs: patch.carbs ?? 0,
              fat: patch.fat ?? 0,
            });
            applyFromNutritionApi(n);
          } catch (e) {
            console.warn('[ChefCam] log calories', e);
          }
          return;
        }

        const raw = await AsyncStorage.getItem(NUTRITION_KEY);
        let base: PersistedNutrition = raw
          ? (JSON.parse(raw) as PersistedNutrition)
          : defaultPersisted(todayKey);
        if (base.dateKey !== todayKey) {
          await mergeDailyCalorieHistory({ [base.dateKey]: base.calories });
          base = defaultPersisted(todayKey);
        }
        const next: PersistedNutrition = {
          dateKey: todayKey,
          calories: base.calories + (patch.calories ?? 0),
          protein: base.protein + (patch.protein ?? 0),
          carbs: base.carbs + (patch.carbs ?? 0),
          fat: base.fat + (patch.fat ?? 0),
        };
        await AsyncStorage.setItem(NUTRITION_KEY, JSON.stringify(next));
        applyPersisted(next);
        setDailyCaloriesHistory(await loadDailyCalorieHistory());
      })();
    },
    [applyPersisted, applyFromNutritionApi, remote, deviceUserId]
  );

  const resetTodayNutrition = useCallback(() => {
    const todayKey = getLocalDateKey();
    void (async () => {
      if (remote && deviceUserId) {
        try {
          const n = await apiPostCaloriesLog({
            userId: deviceUserId,
            dateKey: todayKey,
            reset: true,
          });
          applyFromNutritionApi(n);
        } catch (e) {
          console.warn('[ChefCam] reset calories', e);
        }
        return;
      }

      const raw = await AsyncStorage.getItem(NUTRITION_KEY);
      const parsed: PersistedNutrition | null = raw
        ? (JSON.parse(raw) as PersistedNutrition)
        : null;
      if (parsed && parsed.dateKey !== todayKey) {
        await mergeDailyCalorieHistory({ [parsed.dateKey]: parsed.calories });
      }
      const next = defaultPersisted(todayKey);
      await AsyncStorage.setItem(NUTRITION_KEY, JSON.stringify(next));
      applyPersisted(next);
      setDailyCaloriesHistory(await loadDailyCalorieHistory());
    })();
  }, [applyPersisted, applyFromNutritionApi, remote, deviceUserId]);

  const value = useMemo(
    () => ({
      deviceUserId,
      dataReady,
      appDisplayName,
      saveAppProfile,
      favoriteRecipes,
      toggleFavoriteRecipe,
      favoriteKeyForUrl,
      streak,
      caloriesToday,
      calorieGoal,
      proteinG,
      carbsG,
      fatG,
      proteinGoalG,
      carbsGoalG,
      fatGoalG,
      recentRecipes,
      lastDetectedIngredients,
      pantryStapleIds,
      savePantryStaples,
      webRecipeLinks,
      setWebRecipeLinks: setWebRecipeLinksOnly,
      suggestedRecipes,
      suggestedRecipesLoading,
      hasFridgeScanHistory,
      setScanResults,
      addNutrition,
      resetTodayNutrition,
      dailyCaloriesHistory,
    }),
    [
      deviceUserId,
      dataReady,
      appDisplayName,
      saveAppProfile,
      favoriteRecipes,
      toggleFavoriteRecipe,
      favoriteKeyForUrl,
      streak,
      caloriesToday,
      calorieGoal,
      proteinG,
      carbsG,
      fatG,
      proteinGoalG,
      carbsGoalG,
      fatGoalG,
      recentRecipes,
      lastDetectedIngredients,
      pantryStapleIds,
      savePantryStaples,
      webRecipeLinks,
      setWebRecipeLinksOnly,
      suggestedRecipes,
      suggestedRecipesLoading,
      hasFridgeScanHistory,
      setScanResults,
      addNutrition,
      resetTodayNutrition,
      dailyCaloriesHistory,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppProvider');
  return ctx;
}
