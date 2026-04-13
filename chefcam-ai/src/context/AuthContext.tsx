import type { Session, User } from '@supabase/supabase-js';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as AppleAuthentication from 'expo-apple-authentication';
import * as Crypto from 'expo-crypto';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { Platform } from 'react-native';
import type { OnboardingDraft } from './OnboardingDraftContext';
import type { Database } from '../lib/database.types';
import {
  parseAuthCodeFromUrl,
  parseOAuthCallbackUrl,
  parseOAuthErrorFromUrl,
} from '../lib/oauth';
import { supabase, supabaseConfigured } from '../lib/supabase';

WebBrowser.maybeCompleteAuthSession();

const LOCAL_CALORIE_GOAL_KEY = '@chefcam_calorie_goal_local_v1';
const CAL_GOAL_MIN = 1_000;
const CAL_GOAL_MAX = 6_000;

export type UserProfile = Database['public']['Tables']['profiles']['Row'];

function emptyProfile(userId: string): UserProfile {
  return {
    id: userId,
    display_name: null,
    age: null,
    height_cm: null,
    weight_kg: null,
    activity_level: null,
    calorie_goal: 2400,
    onboarding_completed: false,
    updated_at: null,
  };
}

type AuthContextValue = {
  session: Session | null;
  user: User | null;
  profile: UserProfile | null;
  /** Daily calorie target: profile when signed in, otherwise device default. */
  effectiveCalorieGoal: number;
  initializing: boolean;
  refreshProfile: () => Promise<void>;
  setCalorieGoal: (goal: number) => Promise<{ error: Error | null }>;
  signInWithEmail: (email: string, password: string) => Promise<{ error: Error | null }>;
  signUpWithEmail: (
    email: string,
    password: string
  ) => Promise<{ error: Error | null; session: Session | null }>;
  signInWithGoogle: () => Promise<{ error: Error | null }>;
  signInWithApple: () => Promise<{ error: Error | null }>;
  signOut: () => Promise<void>;
  saveOnboardingProfile: (draft: OnboardingDraft) => Promise<{ error: Error | null }>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [localCalorieGoal, setLocalCalorieGoal] = useState(2400);
  const [initializing, setInitializing] = useState(true);

  const effectiveCalorieGoal =
    profile != null ? profile.calorie_goal : localCalorieGoal;

  const loadProfile = useCallback(async (userId: string) => {
    if (!supabaseConfigured) {
      setProfile(emptyProfile(userId));
      return;
    }
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle();
    if (error) {
      setProfile(emptyProfile(userId));
      return;
    }
    setProfile(data ?? emptyProfile(userId));
  }, []);

  const refreshProfile = useCallback(async () => {
    const uid = session?.user?.id;
    if (uid) await loadProfile(uid);
    else setProfile(null);
  }, [session?.user?.id, loadProfile]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const raw = await AsyncStorage.getItem(LOCAL_CALORIE_GOAL_KEY);
        if (cancelled || raw == null) return;
        const n = parseInt(raw, 10);
        if (Number.isFinite(n) && n >= CAL_GOAL_MIN && n <= CAL_GOAL_MAX) {
          setLocalCalorieGoal(n);
        }
      } catch {
        /* ignore */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!supabaseConfigured) {
      setSession(null);
      setProfile(null);
      setInitializing(false);
      return;
    }

    let mounted = true;

    supabase.auth.getSession().then(async ({ data: { session: s } }) => {
      if (!mounted) return;
      setSession(s);
      if (s?.user) {
        await loadProfile(s.user.id);
      } else {
        setProfile(null);
      }
      if (mounted) setInitializing(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, s) => {
      void (async () => {
        setSession(s);
        if (s?.user) {
          await loadProfile(s.user.id);
        } else {
          setProfile(null);
        }
        setInitializing(false);
      })();
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [loadProfile]);

  const signInWithEmail = useCallback(async (email: string, password: string) => {
    if (!supabaseConfigured) {
      return { error: new Error('Add Supabase keys in .env') };
    }
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    return { error: error ? new Error(error.message) : null };
  }, []);

  const signUpWithEmail = useCallback(async (email: string, password: string) => {
    if (!supabaseConfigured) {
      return { error: new Error('Add Supabase keys in .env'), session: null };
    }
    const { data, error } = await supabase.auth.signUp({ email, password });
    return {
      error: error ? new Error(error.message) : null,
      session: data.session ?? null,
    };
  }, []);

  const signInWithGoogle = useCallback(async () => {
    if (!supabaseConfigured) {
      return { error: new Error('Add Supabase keys in .env') };
    }
    try {
      // Expo Go only handles exp://…/--/… URLs, not the bare app scheme from app.json.
      // Standalone / dev builds resolve to chefcam-ai://… when configured.
      const redirectTo = Linking.createURL('auth/callback');
      if (__DEV__) {
        console.warn(
          '[Google OAuth] Register this exact redirect URL in Supabase (Auth → URL Configuration):',
          redirectTo
        );
      }
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo, skipBrowserRedirect: true },
      });
      if (error) return { error: new Error(error.message) };
      if (!data.url) return { error: new Error('No OAuth URL') };

      const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
      if (result.type !== 'success' || !result.url) {
        const cancelled = result.type === 'cancel' || result.type === 'dismiss';
        return {
          error: new Error(cancelled ? 'Sign in cancelled' : 'Google sign-in did not complete'),
        };
      }

      const oauthErr = parseOAuthErrorFromUrl(result.url);
      if (oauthErr) {
        return { error: new Error(oauthErr) };
      }

      const { access_token, refresh_token } = parseOAuthCallbackUrl(result.url);
      if (access_token && refresh_token) {
        const { error: sessionError } = await supabase.auth.setSession({
          access_token,
          refresh_token,
        });
        return { error: sessionError ? new Error(sessionError.message) : null };
      }

      const code = parseAuthCodeFromUrl(result.url);
      if (code) {
        const { error: sessionError } = await supabase.auth.exchangeCodeForSession(code);
        return { error: sessionError ? new Error(sessionError.message) : null };
      }

      return {
        error: new Error(
          'Could not complete Google sign-in (no code or tokens in redirect URL).'
        ),
      };
    } catch (e) {
      return { error: e instanceof Error ? e : new Error('Google sign-in failed') };
    }
  }, []);

  const signInWithApple = useCallback(async () => {
    if (Platform.OS !== 'ios') {
      return { error: new Error('Apple Sign In is only available on iOS') };
    }
    if (!supabaseConfigured) {
      return { error: new Error('Add Supabase keys in .env') };
    }
    try {
      const available = await AppleAuthentication.isAvailableAsync();
      if (!available) {
        return { error: new Error('Apple Sign In is not available on this device') };
      }

      const rawNonce = Math.random().toString(36).substring(2, 12);
      const hashedNonce = await Crypto.digestStringAsync(
        Crypto.CryptoDigestAlgorithm.SHA256,
        rawNonce,
        { encoding: Crypto.CryptoEncoding.HEX }
      );

      const credential = await AppleAuthentication.signInAsync({
        requestedScopes: [
          AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
          AppleAuthentication.AppleAuthenticationScope.EMAIL,
        ],
        nonce: hashedNonce,
      });

      if (!credential.identityToken) {
        return { error: new Error('Apple did not return an identity token') };
      }

      const { error } = await supabase.auth.signInWithIdToken({
        provider: 'apple',
        token: credential.identityToken,
        nonce: rawNonce,
      });
      return { error: error ? new Error(error.message) : null };
    } catch (e: unknown) {
      if (
        e &&
        typeof e === 'object' &&
        'code' in e &&
        (e as { code: string }).code === 'ERR_REQUEST_CANCELED'
      ) {
        return { error: new Error('Sign in cancelled') };
      }
      return { error: e instanceof Error ? e : new Error('Apple sign-in failed') };
    }
  }, []);

  const signOut = useCallback(async () => {
    if (supabaseConfigured) {
      await supabase.auth.signOut();
    }
    setSession(null);
    setProfile(null);
  }, []);

  const setCalorieGoal = useCallback(
    async (goal: number) => {
      const g = Math.round(goal);
      if (!Number.isFinite(g) || g < CAL_GOAL_MIN || g > CAL_GOAL_MAX) {
        return {
          error: new Error(`Enter a goal between ${CAL_GOAL_MIN.toLocaleString()} and ${CAL_GOAL_MAX.toLocaleString()} kcal`),
        };
      }
      try {
        await AsyncStorage.setItem(LOCAL_CALORIE_GOAL_KEY, String(g));
      } catch (e) {
        return { error: e instanceof Error ? e : new Error('Could not save calorie goal') };
      }
      setLocalCalorieGoal(g);

      const uid = session?.user?.id;
      if (uid && supabaseConfigured) {
        const { error } = await supabase
          .from('profiles')
          .update({
            calorie_goal: g,
            updated_at: new Date().toISOString(),
          })
          .eq('id', uid);
        if (error) return { error: new Error(error.message) };
        await loadProfile(uid);
      }
      return { error: null };
    },
    [session?.user?.id, loadProfile]
  );

  const saveOnboardingProfile = useCallback(
    async (draft: OnboardingDraft) => {
      const uid = session?.user?.id;
      if (!uid) return { error: new Error('Not signed in') };
      if (!supabaseConfigured) {
        return { error: new Error('Add Supabase keys in .env') };
      }

      const age = draft.age.trim() ? parseInt(draft.age, 10) : null;
      const height_cm = draft.heightCm.trim() ? parseInt(draft.heightCm, 10) : null;
      const weight_kg = draft.weightKg.trim() ? parseFloat(draft.weightKg) : null;
      const calorie_goal = draft.calorieGoal.trim()
        ? parseInt(draft.calorieGoal, 10)
        : 2400;

      const { error } = await supabase.from('profiles').upsert(
        {
          id: uid,
          display_name: draft.displayName.trim() || null,
          age: Number.isFinite(age) ? age : null,
          height_cm: Number.isFinite(height_cm) ? height_cm : null,
          weight_kg: Number.isFinite(weight_kg) ? weight_kg : null,
          activity_level: draft.activityLevel || null,
          calorie_goal: Number.isFinite(calorie_goal) ? calorie_goal : 2400,
          onboarding_completed: true,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'id' }
      );

      if (error) return { error: new Error(error.message) };
      const synced =
        Number.isFinite(calorie_goal) && calorie_goal >= CAL_GOAL_MIN && calorie_goal <= CAL_GOAL_MAX
          ? calorie_goal
          : 2400;
      try {
        await AsyncStorage.setItem(LOCAL_CALORIE_GOAL_KEY, String(synced));
      } catch {
        /* non-fatal */
      }
      setLocalCalorieGoal(synced);
      await loadProfile(uid);
      return { error: null };
    },
    [session?.user?.id, loadProfile]
  );

  const value = useMemo(
    () => ({
      session,
      user: session?.user ?? null,
      profile,
      effectiveCalorieGoal,
      initializing,
      refreshProfile,
      setCalorieGoal,
      signInWithEmail,
      signUpWithEmail,
      signInWithGoogle,
      signInWithApple,
      signOut,
      saveOnboardingProfile,
    }),
    [
      session,
      profile,
      effectiveCalorieGoal,
      initializing,
      refreshProfile,
      setCalorieGoal,
      signInWithEmail,
      signUpWithEmail,
      signInWithGoogle,
      signInWithApple,
      signOut,
      saveOnboardingProfile,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
