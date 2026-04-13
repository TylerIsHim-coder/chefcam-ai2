import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PANTRY_STAPLES } from '../constants/pantryStaples';
import { useAuth } from '../context/AuthContext';
import { DAILY_CALORIE_GOAL, useApp } from '../context/AppContext';
import { supabaseConfigured } from '../lib/supabase';
import { chefcamDataBackendConfigured } from '../services/chefcamDataApi';
import { colors } from '../theme/colors';

function sortedKey(ids: readonly string[]): string {
  return [...ids].sort().join('\n');
}

export function ProfileScreen() {
  const insets = useSafeAreaInsets();
  const { user, profile, signOut, session } = useAuth();
  const {
    pantryStapleIds,
    savePantryStaples,
    resetTodayNutrition,
    appDisplayName,
    calorieGoal,
    saveAppProfile,
  } = useApp();
  const remoteData = chefcamDataBackendConfigured();
  const [draftIds, setDraftIds] = useState<string[]>(() => [...pantryStapleIds]);
  const [draftDisplayName, setDraftDisplayName] = useState('');
  const [draftCalorieGoal, setDraftCalorieGoal] = useState(String(DAILY_CALORIE_GOAL));
  const [saveBusy, setSaveBusy] = useState(false);
  const [savedFlash, setSavedFlash] = useState(false);
  const [profileSaveBusy, setProfileSaveBusy] = useState(false);
  const [profileSavedFlash, setProfileSavedFlash] = useState(false);

  useFocusEffect(
    useCallback(() => {
      setDraftIds([...pantryStapleIds]);
      setDraftDisplayName(appDisplayName ?? '');
      setDraftCalorieGoal(String(calorieGoal ?? DAILY_CALORIE_GOAL));
    }, [pantryStapleIds, appDisplayName, calorieGoal])
  );

  const dirty = useMemo(
    () => sortedKey(draftIds) !== sortedKey(pantryStapleIds),
    [draftIds, pantryStapleIds]
  );

  const toggleDraft = useCallback((id: string) => {
    setDraftIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }, []);

  const onSavePantry = useCallback(() => {
    setSaveBusy(true);
    try {
      savePantryStaples(draftIds);
      setSavedFlash(true);
      setTimeout(() => setSavedFlash(false), 2000);
    } finally {
      setSaveBusy(false);
    }
  }, [draftIds, savePantryStaples]);

  const profileDirty =
    remoteData &&
    (draftDisplayName.trim() !== (appDisplayName ?? '').trim() ||
      Math.round(Number(draftCalorieGoal) || 0) !== Math.round(calorieGoal));

  const onSaveAppProfile = useCallback(async () => {
    if (!remoteData) return;
    setProfileSaveBusy(true);
    try {
      const g = Math.round(Number(draftCalorieGoal) || DAILY_CALORIE_GOAL);
      await saveAppProfile({
        displayName: draftDisplayName.trim() || null,
        calorieGoal: g,
      });
      setProfileSavedFlash(true);
      setTimeout(() => setProfileSavedFlash(false), 2000);
    } catch (e) {
      Alert.alert(
        'Could not save',
        e instanceof Error ? e.message : 'Check your connection and API URL.'
      );
    } finally {
      setProfileSaveBusy(false);
    }
  }, [
    remoteData,
    draftDisplayName,
    draftCalorieGoal,
    saveAppProfile,
    appDisplayName,
    calorieGoal,
  ]);

  const onResetCaloriesPress = useCallback(() => {
    Alert.alert(
      'Reset today’s calories?',
      'This clears all calories and macros logged for today on this device. Your recipe scans and streak are not affected.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Reset',
          style: 'destructive',
          onPress: () => resetTodayNutrition(),
        },
      ]
    );
  }, [resetTodayNutrition]);

  return (
    <View style={[styles.root, { paddingTop: insets.top + 24 }]}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={styles.title}>Profile</Text>

        {remoteData ? (
          <View style={styles.serverBlock}>
            <Text style={styles.serverTitle}>ChefCam sync</Text>
            <Text style={styles.serverSub}>
              Your scans, calories, streak, and saved recipes are tied to this device and
              stored on your ChefCam server when EXPO_PUBLIC_CHEFCAM_API_URL is set.
            </Text>
            <Text style={styles.label}>Display name</Text>
            <TextInput
              style={styles.textField}
              value={draftDisplayName}
              onChangeText={setDraftDisplayName}
              placeholder="Your name"
              placeholderTextColor={colors.textSecondary}
              autoCapitalize="words"
            />
            <Text style={styles.label}>Daily calorie goal</Text>
            <TextInput
              style={styles.textField}
              value={draftCalorieGoal}
              onChangeText={setDraftCalorieGoal}
              keyboardType="number-pad"
              placeholder={String(DAILY_CALORIE_GOAL)}
              placeholderTextColor={colors.textSecondary}
            />
            <Pressable
              style={[
                styles.savePantryBtn,
                (!profileDirty || profileSaveBusy) && styles.savePantryBtnDisabled,
              ]}
              onPress={() => void onSaveAppProfile()}
              disabled={!profileDirty || profileSaveBusy}
            >
              {profileSaveBusy ? (
                <ActivityIndicator color="#FFF" />
              ) : (
                <Text style={styles.savePantryBtnText}>
                  {!profileDirty && profileSavedFlash ? 'Saved' : 'Save profile to server'}
                </Text>
              )}
            </Pressable>
          </View>
        ) : null}

        {supabaseConfigured && user ? (
          <>
            <Text style={styles.label}>Name</Text>
            <Text style={styles.value}>
              {profile?.display_name ?? 'Not set'}
            </Text>
            <Text style={styles.label}>Email</Text>
            <Text style={styles.value}>{user.email ?? '—'}</Text>
          </>
        ) : (
          <Text style={styles.sub}>
            {`Sign in is available when Supabase is configured (.env). Without it, you're in local preview mode.`}
          </Text>
        )}

        <View style={styles.caloriesBlock}>
          <Text style={styles.caloriesTitle}>Today’s calories</Text>
          <Text style={styles.caloriesSub}>
            Reset logged calories and macros for the current day if you need to start
            over. Your daily goal on Home stays the same.
          </Text>
          <Pressable
            style={styles.resetCaloriesBtn}
            onPress={onResetCaloriesPress}
            accessibilityRole="button"
            accessibilityLabel="Reset calories logged for today"
          >
            <Text style={styles.resetCaloriesBtnText}>Reset today’s calories</Text>
          </Pressable>
        </View>

        <View style={styles.pantryBlock}>
          <Text style={styles.pantryTitle}>Pantry staples</Text>
          <Text style={styles.pantrySub}>
            Tap items you usually keep stocked. They count toward in-app recipe matching
            and web recipe picks after a scan. Tap Save to store your selection
            {remoteData ? ' on the server' : ' on this device'}.
          </Text>
          <View style={styles.pantryGrid}>
            {PANTRY_STAPLES.map((s) => {
              const on = draftIds.includes(s.id);
              return (
                <Pressable
                  key={s.id}
                  onPress={() => toggleDraft(s.id)}
                  style={[styles.pantryChip, on && styles.pantryChipOn]}
                >
                  <Text
                    style={[styles.pantryChipText, on && styles.pantryChipTextOn]}
                    numberOfLines={2}
                  >
                    {s.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Pressable
            style={[styles.savePantryBtn, (!dirty || saveBusy) && styles.savePantryBtnDisabled]}
            onPress={onSavePantry}
            disabled={!dirty || saveBusy}
          >
            {saveBusy ? (
              <ActivityIndicator color="#FFF" />
            ) : (
              <Text style={styles.savePantryBtnText}>
                {!dirty && savedFlash ? 'Saved' : 'Save pantry staples'}
              </Text>
            )}
          </Pressable>
          {!remoteData && !session ? (
            <Text style={styles.pantryHint}>
              Sign in to save pantry staples on this device across sessions.
            </Text>
          ) : null}
        </View>

        {supabaseConfigured && user ? (
          <Pressable style={styles.signOut} onPress={() => void signOut()}>
            <Text style={styles.signOutText}>Sign out</Text>
          </Pressable>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
  scroll: {
    paddingHorizontal: 24,
    paddingBottom: 120,
  },
  title: {
    fontSize: 28,
    fontWeight: '800',
    color: colors.text,
    marginBottom: 24,
  },
  serverBlock: {
    marginBottom: 8,
    paddingBottom: 20,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  serverTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.text,
    marginBottom: 8,
  },
  serverSub: {
    fontSize: 14,
    color: colors.textSecondary,
    lineHeight: 21,
    marginBottom: 16,
  },
  textField: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 16,
    color: colors.text,
    backgroundColor: colors.surface,
    marginBottom: 4,
  },
  label: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginTop: 16,
    marginBottom: 6,
  },
  value: {
    fontSize: 17,
    color: colors.text,
    fontWeight: '600',
  },
  sub: {
    fontSize: 16,
    color: colors.textSecondary,
    lineHeight: 24,
    marginBottom: 8,
  },
  caloriesBlock: {
    marginTop: 28,
    paddingTop: 24,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  caloriesTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.text,
    marginBottom: 8,
  },
  caloriesSub: {
    fontSize: 14,
    color: colors.textSecondary,
    lineHeight: 21,
    marginBottom: 16,
  },
  resetCaloriesBtn: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: 16,
    borderRadius: 16,
    alignItems: 'center',
  },
  resetCaloriesBtnText: {
    color: colors.text,
    fontSize: 16,
    fontWeight: '700',
  },
  pantryBlock: {
    marginTop: 28,
    paddingTop: 24,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  pantryTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.text,
    marginBottom: 8,
  },
  pantrySub: {
    fontSize: 14,
    color: colors.textSecondary,
    lineHeight: 21,
    marginBottom: 16,
  },
  pantryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  pantryChip: {
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    maxWidth: '100%',
  },
  pantryChipOn: {
    borderColor: colors.text,
    backgroundColor: '#F4F4F5',
  },
  pantryChipText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textSecondary,
    maxWidth: 200,
  },
  pantryChipTextOn: {
    color: colors.text,
    fontWeight: '700',
  },
  savePantryBtn: {
    marginTop: 20,
    backgroundColor: colors.text,
    paddingVertical: 16,
    borderRadius: 16,
    alignItems: 'center',
  },
  savePantryBtnDisabled: {
    opacity: 0.45,
  },
  savePantryBtnText: {
    color: '#FFF',
    fontSize: 16,
    fontWeight: '700',
  },
  pantryHint: {
    marginTop: 10,
    fontSize: 13,
    color: colors.textSecondary,
    lineHeight: 18,
  },
  signOut: {
    marginTop: 28,
    backgroundColor: colors.text,
    paddingVertical: 16,
    borderRadius: 16,
    alignItems: 'center',
  },
  signOutText: {
    color: '#FFF',
    fontSize: 16,
    fontWeight: '700',
  },
});
