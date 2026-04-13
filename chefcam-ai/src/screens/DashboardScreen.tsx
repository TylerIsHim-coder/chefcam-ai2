import React, { useEffect, useState } from 'react';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { NutritionRing } from '../components/NutritionRing';
import { RecipeCardStars } from '../components/RecipeCardStars';
import { RecipeCoverImage } from '../components/RecipeCoverImage';
import { useAuth } from '../context/AuthContext';
import { useApp } from '../context/AppContext';
import { chefcamDataBackendConfigured } from '../services/chefcamDataApi';
import type { MainTabParamList } from '../navigation/types';
import { getLocalDateKey } from '../utils/dateKey';
import { getRecipeCardRating, getWebRecipeCardRating } from '../utils/recipeDisplayRating';
import { openRecipeDetail } from '../utils/openRecipeDetail';
import { colors } from '../theme/colors';

const WEEK = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

function startOfWeekSunday(d: Date): Date {
  const x = new Date(d);
  const day = x.getDay();
  x.setDate(x.getDate() - day);
  x.setHours(0, 0, 0, 0);
  return x;
}

function formatWeekDates(anchor: Date): Date[] {
  const start = startOfWeekSunday(anchor);
  return Array.from({ length: 7 }, (_, i) => {
    const n = new Date(start);
    n.setDate(start.getDate() + i);
    return n;
  });
}

function sameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

/** True once the local calendar day has ended (at start of the following day). */
function isCalendarDayInPast(day: Date, now: Date): boolean {
  const startOfNext = new Date(
    day.getFullYear(),
    day.getMonth(),
    day.getDate() + 1,
    0,
    0,
    0,
    0
  );
  return now.getTime() >= startOfNext.getTime();
}

function caloriesForCalendarDay(
  day: Date,
  now: Date,
  caloriesToday: number,
  history: Record<string, number>
): number {
  if (sameDay(day, now)) {
    return caloriesToday;
  }
  const key = getLocalDateKey(day);
  const v = history[key];
  return typeof v === 'number' && Number.isFinite(v) ? v : 0;
}

type DayRingStatus = 'met' | 'missed' | 'pending' | 'neutral';

/** Black “still working on it” ring only for today. Other days use green/red or no ring. */
function dayRingStatus(
  day: Date,
  now: Date,
  caloriesToday: number,
  history: Record<string, number>,
  goal: number
): DayRingStatus {
  const cals = caloriesForCalendarDay(day, now, caloriesToday, history);
  if (cals >= goal) return 'met';
  if (isCalendarDayInPast(day, now)) return 'missed';
  if (sameDay(day, now)) return 'pending';
  return 'neutral';
}

export function DashboardScreen() {
  const insets = useSafeAreaInsets();
  const tabNav = useNavigation<BottomTabNavigationProp<MainTabParamList>>();
  const { profile } = useAuth();
  const {
    streak,
    caloriesToday,
    calorieGoal,
    suggestedRecipes,
    suggestedRecipesLoading,
    hasFridgeScanHistory,
    dailyCaloriesHistory,
    appDisplayName,
    favoriteRecipes,
  } = useApp();
  const remoteData = chefcamDataBackendConfigured();

  const [clock, setClock] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setClock(new Date()), 30_000);
    return () => clearInterval(id);
  }, []);

  const today = clock;
  const [selected, setSelected] = useState(() => new Date());
  const weekDates = formatWeekDates(today);

  const calProgress = Math.min(caloriesToday / Math.max(calorieGoal, 1), 1);
  const calLeft = Math.max(0, calorieGoal - caloriesToday);

  const hiName =
    remoteData && appDisplayName?.trim()
      ? appDisplayName.trim()
      : profile?.display_name?.trim() || 'there';
  const avatarLetter = hiName.charAt(0).toUpperCase() || 'T';

  return (
    <View style={[styles.root, { paddingTop: insets.top + 8 }]}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        <View style={styles.headerRow}>
          <View style={styles.profileBlock}>
            <View style={styles.avatar} accessibilityLabel="Profile">
              <Text style={styles.avatarLetter}>{avatarLetter}</Text>
            </View>
            <View>
              <Text style={styles.hiName}>Hi, {hiName}</Text>
              <Text style={styles.subHi}>Ready to cook?</Text>
            </View>
          </View>
          <View style={styles.streakPill}>
            <MaterialCommunityIcons
              name="fire"
              size={18}
              color={colors.accentOrange}
            />
            <Text style={styles.streakNum}>{streak}</Text>
          </View>
        </View>

        <View style={styles.weekRow}>
          {weekDates.map((date, i) => {
            const isSel = sameDay(date, selected);
            const label = WEEK[i] ?? '—';
            const ring = dayRingStatus(
              date,
              today,
              caloriesToday,
              dailyCaloriesHistory,
              calorieGoal
            );
            const ringStyle =
              ring === 'met'
                ? styles.dayNumWrapMet
                : ring === 'missed'
                  ? styles.dayNumWrapMissed
                  : ring === 'pending'
                    ? styles.dayNumWrapPending
                    : styles.dayNumWrapNeutral;
            return (
              <Pressable
                key={i}
                onPress={() => setSelected(date)}
                style={styles.dayCell}
              >
                <Text style={styles.dayLetter}>{label}</Text>
                <View
                  style={[
                    styles.dayNumWrap,
                    ringStyle,
                    isSel && styles.dayNumWrapSelected,
                  ]}
                >
                  <Text
                    style={[
                      styles.dayNum,
                      isSel && styles.dayNumSelected,
                    ]}
                  >
                    {date.getDate()}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </View>

        <View style={styles.calRingCard}>
          <View style={styles.calLeft}>
            <Text style={styles.statLabel}>CALORIES</Text>
            <Text style={styles.calRemainBig}>{calLeft.toLocaleString()}</Text>
            <Text style={styles.calRemainSub}>Calories left</Text>
            <Text style={styles.calTiny}>
              {caloriesToday.toLocaleString()} / {calorieGoal.toLocaleString()} cooked today
            </Text>
          </View>
          <NutritionRing
            size={118}
            strokeWidth={11}
            progress={calProgress}
            color={colors.text}
            trackColor={colors.border}
          >
            <MaterialCommunityIcons
              name="fire"
              size={30}
              color={colors.accentOrange}
            />
          </NutritionRing>
        </View>

        <View style={styles.suggestedHeaderBlock}>
          <Text style={styles.sectionTitle}>Suggested For You</Text>
          <Text style={styles.sectionSubtitle}>
            Based on your most scanned ingredients
          </Text>
        </View>

        {!hasFridgeScanHistory ? (
          <View style={styles.suggestedEmpty}>
            <View style={styles.suggestedEmptyIconRing} accessibilityLabel="No scans yet">
              <MaterialCommunityIcons
                name="fridge-outline"
                size={52}
                color={colors.textSecondary}
              />
            </View>
          </View>
        ) : suggestedRecipesLoading ? (
          <View style={styles.suggestedLoading}>
            <ActivityIndicator size="large" color={colors.accentBlue} />
            <Text style={styles.suggestedLoadingText}>Updating suggestions…</Text>
          </View>
        ) : suggestedRecipes.length === 0 ? (
          <View style={styles.suggestedEmpty}>
            <View
              style={styles.suggestedEmptyIconRing}
              accessibilityLabel="Suggestions unavailable"
            >
              <MaterialCommunityIcons
                name="silverware-fork-knife"
                size={48}
                color={colors.textSecondary}
              />
            </View>
            <Text style={styles.suggestedEmptyHint}>
              Nothing here yet — try again after your next scan.
            </Text>
          </View>
        ) : (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.recipesScroll}
          >
            {suggestedRecipes.map((recipe) => (
              <Pressable
                key={recipe.id}
                style={styles.recipeCard}
                onPress={() =>
                  openRecipeDetail(tabNav, {
                    url: recipe.url,
                    initialTitle: recipe.title,
                    initialSource: recipe.source,
                    initialImage: recipe.image,
                    initialKcal: recipe.kcal,
                    initialRating: getRecipeCardRating(recipe),
                  })
                }
              >
                <View style={styles.recipeImageWrap}>
                  <RecipeCoverImage
                    pageUrl={recipe.url}
                    fallbackImageUri={recipe.image}
                    style={styles.recipeImage}
                  />
                  <View style={styles.kcalBadge}>
                    <MaterialCommunityIcons
                      name="fire"
                      size={14}
                      color={colors.accentOrange}
                    />
                    <Text style={styles.kcalText}>
                      {recipe.kcal} kcal
                    </Text>
                  </View>
                </View>
                <View style={styles.recipeMeta}>
                  <Text style={styles.recipeSource}>{recipe.source}</Text>
                  <View style={styles.timeRow}>
                    <Ionicons
                      name="time-outline"
                      size={14}
                      color={colors.textSecondary}
                    />
                    <Text style={styles.timeText}>{recipe.time}</Text>
                  </View>
                </View>
                <Text style={styles.recipeTitle} numberOfLines={2}>
                  {recipe.title}
                </Text>
                <View style={styles.recipeStarsRow}>
                  <RecipeCardStars rating={getRecipeCardRating(recipe)} />
                </View>
              </Pressable>
            ))}
          </ScrollView>
        )}

        {favoriteRecipes.length > 0 ? (
          <>
            <View style={styles.savedHeaderBlock}>
              <Text style={styles.sectionTitle}>Saved recipes</Text>
              <Text style={styles.sectionSubtitle}>Tap to open in the recipe viewer</Text>
            </View>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.recipesScroll}
            >
              {favoriteRecipes.map((f, idx) => {
                const u = typeof f.url === 'string' ? f.url : '';
                if (!u) return null;
                const t = typeof f.title === 'string' ? f.title : 'Recipe';
                const src = typeof f.source === 'string' ? f.source : undefined;
                const img = typeof f.image === 'string' ? f.image : undefined;
                const rt =
                  typeof f.rating === 'number' && Number.isFinite(f.rating)
                    ? f.rating
                    : undefined;
                const kcal =
                  typeof f.calories === 'number' && f.calories > 0 ? f.calories : undefined;
                const likes =
                  typeof f.aggregateLikes === 'number' && Number.isFinite(f.aggregateLikes)
                    ? f.aggregateLikes
                    : undefined;
                return (
                  <Pressable
                    key={`${u}-${idx}`}
                    style={styles.recipeCard}
                    onPress={() =>
                      openRecipeDetail(tabNav, {
                        url: u,
                        initialTitle: t,
                        initialSource: src,
                        initialImage: img,
                        initialKcal: kcal,
                        initialRating: rt,
                      })
                    }
                  >
                    <View style={styles.recipeImageWrap}>
                      <RecipeCoverImage
                        pageUrl={u}
                        primaryImageUri={img}
                        fallbackImageUri={img}
                        style={styles.recipeImage}
                      />
                      {kcal != null ? (
                        <View style={styles.kcalBadge}>
                          <MaterialCommunityIcons
                            name="fire"
                            size={14}
                            color={colors.accentOrange}
                          />
                          <Text style={styles.kcalText}>{kcal} kcal</Text>
                        </View>
                      ) : null}
                    </View>
                    <View style={styles.recipeMeta}>
                      {src ? <Text style={styles.recipeSource}>{src}</Text> : null}
                    </View>
                    <Text style={styles.recipeTitle} numberOfLines={2}>
                      {t}
                    </Text>
                    <View style={styles.recipeStarsRow}>
                      <RecipeCardStars
                        rating={getWebRecipeCardRating({
                          url: u,
                          title: t,
                          rating: rt,
                          aggregateLikes: likes,
                        })}
                      />
                    </View>
                  </Pressable>
                );
              })}
            </ScrollView>
          </>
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
  scrollContent: {
    paddingHorizontal: 20,
    paddingBottom: 120,
  },
  savedHeaderBlock: {
    marginTop: 28,
    marginBottom: 12,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 20,
  },
  profileBlock: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  avatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#C7C7CC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarLetter: {
    fontSize: 22,
    fontWeight: '700',
    color: '#636366',
  },
  hiName: {
    fontSize: 20,
    fontWeight: '700',
    color: colors.text,
  },
  subHi: {
    fontSize: 14,
    color: colors.textSecondary,
    marginTop: 2,
  },
  streakPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.surface,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.border,
  },
  streakNum: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.text,
  },
  weekRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 20,
    paddingHorizontal: 4,
  },
  dayCell: {
    alignItems: 'center',
    gap: 8,
    minWidth: 36,
  },
  dayLetter: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  dayNumWrap: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
  },
  dayNumWrapNeutral: {
    borderStyle: 'solid',
    borderColor: 'transparent',
  },
  dayNumWrapPending: {
    borderStyle: 'dashed',
    borderColor: colors.text,
  },
  dayNumWrapMet: {
    borderStyle: 'dashed',
    borderColor: '#34C759',
  },
  dayNumWrapMissed: {
    borderStyle: 'dashed',
    borderColor: '#FF3B30',
  },
  dayNumWrapSelected: {
    backgroundColor: colors.surface,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 3,
    elevation: 2,
  },
  dayNum: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  dayNumSelected: {
    color: colors.text,
    fontWeight: '700',
  },
  calRingCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.surface,
    borderRadius: 22,
    paddingVertical: 18,
    paddingHorizontal: 20,
    marginBottom: 28,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 3,
  },
  calLeft: {
    flex: 1,
    paddingRight: 12,
  },
  statLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.8,
    color: colors.textSecondary,
    marginBottom: 6,
  },
  calRemainBig: {
    fontSize: 34,
    fontWeight: '700',
    color: colors.text,
    letterSpacing: -0.5,
  },
  calRemainSub: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.textSecondary,
    marginTop: 2,
  },
  calTiny: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 8,
    fontWeight: '500',
  },
  suggestedHeaderBlock: {
    marginBottom: 12,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.text,
  },
  sectionSubtitle: {
    fontSize: 13,
    fontWeight: '500',
    color: colors.textSecondary,
    marginTop: 6,
    lineHeight: 18,
  },
  suggestedEmpty: {
    backgroundColor: colors.surface,
    borderRadius: 20,
    paddingVertical: 28,
    paddingHorizontal: 20,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 132,
  },
  suggestedEmptyIconRing: {
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  suggestedEmptyHint: {
    marginTop: 14,
    fontSize: 13,
    fontWeight: '500',
    color: colors.textSecondary,
    textAlign: 'center',
    lineHeight: 18,
    paddingHorizontal: 12,
  },
  suggestedLoading: {
    minHeight: 160,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  suggestedLoadingText: {
    marginTop: 12,
    fontSize: 14,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  recipesScroll: {
    gap: 14,
    paddingRight: 8,
  },
  recipeCard: {
    width: 220,
    backgroundColor: colors.surface,
    borderRadius: 20,
    overflow: 'hidden',
    paddingBottom: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.08,
    shadowRadius: 10,
    elevation: 4,
  },
  recipeImageWrap: {
    position: 'relative',
  },
  recipeImage: {
    width: '100%',
    height: 140,
    backgroundColor: colors.border,
  },
  kcalBadge: {
    position: 'absolute',
    top: 10,
    left: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(255,255,255,0.95)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 20,
  },
  kcalText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.text,
  },
  recipeMeta: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 12,
    marginTop: 10,
  },
  recipeSource: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.6,
    color: colors.textSecondary,
    flex: 1,
  },
  timeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  timeText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  recipeTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.text,
    paddingHorizontal: 12,
    marginTop: 6,
    lineHeight: 20,
  },
  recipeStarsRow: {
    paddingHorizontal: 12,
    marginTop: 8,
    marginBottom: 10,
  },
});
