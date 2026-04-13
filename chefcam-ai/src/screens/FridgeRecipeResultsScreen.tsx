import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useCallback } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, UIManager, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RecipeCardStars } from '../components/RecipeCardStars';
import { RecipeCoverImage } from '../components/RecipeCoverImage';
import { useApp } from '../context/AppContext';
import type { MainStackParamList } from '../navigation/types';
import { colors } from '../theme/colors';
import { getWebRecipeCardRating } from '../utils/recipeDisplayRating';
import { openRecipeDetail } from '../utils/openRecipeDetail';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

function macroLine(link: {
  protein?: number;
  carbs?: number;
  fat?: number;
}): string | null {
  const p = link.protein;
  const c = link.carbs;
  const f = link.fat;
  if (p == null && c == null && f == null) return null;
  const parts: string[] = [];
  if (p != null) parts.push(`${p}g protein`);
  if (c != null) parts.push(`${c}g carbs`);
  if (f != null) parts.push(`${f}g fat`);
  return parts.join(' · ');
}

export function FridgeRecipeResultsScreen() {
  const insets = useSafeAreaInsets();
  const navigation =
    useNavigation<NativeStackNavigationProp<MainStackParamList>>();
  const { webRecipeLinks } = useApp();

  const onDone = useCallback(() => {
    navigation.popToTop();
  }, [navigation]);

  return (
    <View
      style={[
        styles.root,
        { paddingTop: insets.top + 8, paddingBottom: Math.max(insets.bottom, 16) + 8 },
      ]}
    >
      <View style={styles.header}>
        <Pressable style={styles.headerIcon} onPress={onDone} hitSlop={10}>
          <Ionicons name="chevron-back" size={26} color={colors.text} />
        </Pressable>
        <View style={styles.headerText}>
          <Text style={styles.title}>Your recipes</Text>
          <Text style={styles.subtitle}>
            From your scan — tap a card for full details or to open the recipe site.
          </Text>
        </View>
        <View style={{ width: 34 }} />
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        {webRecipeLinks.length === 0 ? (
          <Text style={styles.empty}>No recipes loaded yet.</Text>
        ) : (
          <View style={styles.listBlock}>
            {webRecipeLinks.map((link, idx) => {
              const macros = macroLine(link);
              return (
                <Pressable
                  key={`${idx}-${link.title}-${link.url || 'no-url'}`}
                  style={styles.row}
                  onPress={() =>
                    openRecipeDetail(navigation, {
                      url: link.url,
                      initialTitle: link.title,
                      initialSource: link.source,
                      initialKcal: link.calories,
                      initialRating: getWebRecipeCardRating(link),
                    })
                  }
                >
                  <RecipeCoverImage pageUrl={link.url} style={styles.thumb} />
                  <View style={styles.textCol}>
                    <Text style={styles.rowTitle} numberOfLines={2}>
                      {link.title}
                    </Text>
                    <View style={styles.stars}>
                      <RecipeCardStars rating={getWebRecipeCardRating(link)} />
                    </View>
                    <Text style={styles.source}>{link.source}</Text>
                    <View style={styles.metaRow}>
                      {link.readyInMinutes != null ? (
                        <View style={styles.timeRow}>
                          <Ionicons name="time-outline" size={14} color={colors.textSecondary} />
                          <Text style={styles.timeText}>{link.readyInMinutes} min</Text>
                        </View>
                      ) : null}
                    </View>
                    {(link.description ?? link.reason) ? (
                      <Text style={styles.reason} numberOfLines={3}>
                        {link.description ?? link.reason}
                      </Text>
                    ) : null}
                    {macros ? (
                      <Text style={styles.macro} numberOfLines={1}>
                        {macros}
                      </Text>
                    ) : null}
                  </View>
                </Pressable>
              );
            })}
          </View>
        )}
      </ScrollView>

      <Pressable style={styles.doneBtn} onPress={onDone}>
        <Text style={styles.doneBtnText}>Done</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.surface,
    paddingHorizontal: 18,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
    gap: 8,
  },
  headerIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
  },
  headerText: {
    flex: 1,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.text,
  },
  subtitle: {
    fontSize: 13,
    color: colors.textSecondary,
    marginTop: 4,
    lineHeight: 18,
    fontWeight: '600',
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingBottom: 12,
  },
  empty: {
    fontSize: 15,
    color: colors.textSecondary,
    textAlign: 'center',
    marginTop: 32,
  },
  listBlock: {
    marginTop: 4,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    paddingVertical: 14,
    paddingHorizontal: 14,
    marginBottom: 10,
    borderRadius: 14,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  thumb: {
    width: 72,
    height: 72,
    borderRadius: 12,
    flexShrink: 0,
  },
  textCol: {
    flex: 1,
  },
  rowTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.text,
  },
  stars: {
    marginTop: 6,
  },
  source: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textSecondary,
    marginTop: 4,
    letterSpacing: 0.4,
  },
  metaRow: {
    marginTop: 6,
  },
  timeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  timeText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  reason: {
    fontSize: 13,
    color: colors.textSecondary,
    marginTop: 6,
    lineHeight: 18,
  },
  macro: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 4,
    fontWeight: '600',
  },
  doneBtn: {
    marginTop: 8,
    backgroundColor: colors.text,
    paddingVertical: 16,
    borderRadius: 14,
    alignItems: 'center',
  },
  doneBtnText: {
    color: '#FFF',
    fontSize: 17,
    fontWeight: '700',
  },
});
