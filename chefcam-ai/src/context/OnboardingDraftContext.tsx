import AsyncStorage from '@react-native-async-storage/async-storage';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';

const STORAGE_KEY = '@chefcam_onboarding_draft';

export type ActivityLevel = 'sedentary' | 'light' | 'moderate' | 'active' | '';

export type OnboardingDraft = {
  displayName: string;
  age: string;
  heightCm: string;
  weightKg: string;
  activityLevel: ActivityLevel;
  calorieGoal: string;
};

const defaultDraft: OnboardingDraft = {
  displayName: '',
  age: '',
  heightCm: '',
  weightKg: '',
  activityLevel: '',
  calorieGoal: '2400',
};

type Ctx = {
  draft: OnboardingDraft;
  setDraft: (patch: Partial<OnboardingDraft>) => void;
  resetDraft: () => void;
  loadDraft: () => Promise<void>;
};

const OnboardingDraftContext = createContext<Ctx | null>(null);

export function OnboardingDraftProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [draft, setDraftState] = useState<OnboardingDraft>(defaultDraft);

  const setDraft = useCallback((patch: Partial<OnboardingDraft>) => {
    setDraftState((prev) => ({ ...prev, ...patch }));
  }, []);

  const resetDraft = useCallback(() => {
    setDraftState(defaultDraft);
    void AsyncStorage.removeItem(STORAGE_KEY);
  }, []);

  const loadDraft = useCallback(async () => {
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<OnboardingDraft>;
        setDraftState({ ...defaultDraft, ...parsed });
      }
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    void loadDraft();
  }, [loadDraft]);

  useEffect(() => {
    const t = setTimeout(() => {
      void AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(draft));
    }, 400);
    return () => clearTimeout(t);
  }, [draft]);

  const value = useMemo(
    () => ({
      draft,
      setDraft,
      resetDraft,
      loadDraft,
    }),
    [draft, setDraft, resetDraft, loadDraft]
  );

  return (
    <OnboardingDraftContext.Provider value={value}>
      {children}
    </OnboardingDraftContext.Provider>
  );
}

export function useOnboardingDraft() {
  const ctx = useContext(OnboardingDraftContext);
  if (!ctx) {
    throw new Error('useOnboardingDraft requires OnboardingDraftProvider');
  }
  return ctx;
}
