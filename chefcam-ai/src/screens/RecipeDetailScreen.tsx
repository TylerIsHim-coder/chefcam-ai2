import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import * as Linking from 'expo-linking';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  type AppStateStatus,
  Dimensions,
  Modal,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { MainStackParamList } from '../navigation/types';
import { RecipeCoverImage } from '../components/RecipeCoverImage';
import {
  displayHostname,
  fetchRecipeDetailMeta,
  type RecipeDetailMeta,
} from '../services/fetchRecipeDetailMeta';
import { useApp } from '../context/AppContext';
import { chefcamDataBackendConfigured } from '../services/chefcamDataApi';
import { useBriefToast } from '../hooks/useBriefToast';
import { colors } from '../theme/colors';
import { computeRecipeHealthScore } from '../utils/recipeHealthScore';
import {
  isLikelyPublisherSearchUrl,
  recipeSearchOutboundLabel,
} from '../utils/recipeSiteSearchUrl';
import { chefcamBackendConfigured, chefcamGetRecipeUrl } from '../services/chefcamApi';

const { width: SCREEN_W, height: SCREEN_H } = Dimensions.get('window');
const HERO_H = Math.min(400, Math.max(280, Math.round(SCREEN_H * 0.36)));
const CARD_OVERLAP = 88;
const CARD_TOP_RADIUS = 36;
const FOOTER_EXTRA = 100;

type Props = NativeStackScreenProps<MainStackParamList, 'RecipeDetail'>;

type CookLogPayload = {
  title: string;
  calories: number;
  proteinG?: number;
  carbsG?: number;
  fatG?: number;
};

function formatOpenedTime(): string {
  return new Date().toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function RecipeDetailScreen({ navigation, route }: Props) {
  const insets = useSafeAreaInsets();
  const {
    url,
    initialTitle,
    initialSource,
    initialImage,
    initialKcal,
  } = route.params;
  const { addNutrition, favoriteKeyForUrl, toggleFavoriteRecipe } = useApp();
  const { show: showToast, ToastView } = useBriefToast(112);

  const [meta, setMeta] = useState<RecipeDetailMeta | null>(null);
  const [loading, setLoading] = useState(true);
  const [repairingUrl, setRepairingUrl] = useState(false);
  const [cookSheetPayload, setCookSheetPayload] = useState<CookLogPayload | null>(null);
  const [servings, setServings] = useState(1);
  const [servingsModal, setServingsModal] = useState(false);
  const [servingsDraft, setServingsDraft] = useState('1');
  const [fixModal, setFixModal] = useState(false);
  const [fixNote, setFixNote] = useState('');

  const openedTimeLabel = useMemo(() => formatOpenedTime(), []);
  const pendingCookAfterSafariRef = useRef<CookLogPayload | null>(null);
  const appStateRef = useRef<AppStateStatus>(AppState.currentState);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    void fetchRecipeDetailMeta(url).then((m) => {
      if (!cancelled) {
        setMeta(m);
        setLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [url]);

  // Auto-repair: if the page is a 404, try to resolve a real article URL from the backend.
  useEffect(() => {
    if (!meta || repairingUrl) return;
    const title = meta.title?.toLowerCase() ?? '';
    const looks404 =
      meta.status === 404 ||
      title.includes('404') ||
      title.includes('page not found') ||
      title.includes('not found') ||
      title.includes('oops');
    if (!looks404) return;
    if (!chefcamBackendConfigured()) return;
    const recipeTitle = initialTitle?.trim() || meta.title?.trim() || '';
    const website = initialSource?.trim() || displayHostname(url);
    if (!recipeTitle || !website) return;
    setRepairingUrl(true);
    void (async () => {
      try {
        const out = await chefcamGetRecipeUrl(recipeTitle, website);
        if (out.url && out.url.trim() && out.url.trim() !== url.trim()) {
          navigation.replace('RecipeDetail', {
            ...route.params,
            url: out.url.trim(),
          });
        }
      } finally {
        setRepairingUrl(false);
      }
    })();
  }, [meta, repairingUrl, initialTitle, initialSource, url, navigation, route.params]);

  useFocusEffect(
    useCallback(() => {
      return () => {
        pendingCookAfterSafariRef.current = null;
        setCookSheetPayload(null);
      };
    }, [])
  );

  useEffect(() => {
    const sub = AppState.addEventListener('change', (next: AppStateStatus) => {
      const prev = appStateRef.current;
      appStateRef.current = next;
      if (
        next === 'active' &&
        (prev === 'background' || prev === 'inactive') &&
        pendingCookAfterSafariRef.current != null
      ) {
        setCookSheetPayload(pendingCookAfterSafariRef.current);
        pendingCookAfterSafariRef.current = null;
      }
    });
    return () => sub.remove();
  }, []);

  const metaTitle = meta?.title?.trim();
  const metaLooksLikeSearchPage =
    !!metaTitle &&
    (/^search results\b/i.test(metaTitle) ||
      /^find recipes\b/i.test(metaTitle) ||
      metaTitle.length > 140);
  const title =
    isLikelyPublisherSearchUrl(url) || metaLooksLikeSearchPage
      ? initialTitle?.trim() || metaTitle || 'Recipe'
      : metaTitle || initialTitle?.trim() || 'Recipe';
  const siteLabel = meta?.siteName || initialSource || displayHostname(url);
  const fallbackHeroImage =
    meta?.imageUrl && /^https:\/\//i.test(meta.imageUrl)
      ? meta.imageUrl
      : initialImage && /^https:\/\//i.test(initialImage.trim())
        ? initialImage.trim()
        : undefined;

  const baseCalories =
    meta?.calories != null && meta.calories > 0
      ? Math.round(meta.calories)
      : initialKcal != null && initialKcal > 0
        ? Math.round(initialKcal)
        : null;
  const baseP = meta?.proteinG ?? null;
  const baseC = meta?.carbsG ?? null;
  const baseF = meta?.fatG ?? null;

  const scaledCalories =
    baseCalories != null ? Math.round(baseCalories * servings) : null;
  const scaledP = baseP != null ? Math.round(baseP * servings * 10) / 10 : null;
  const scaledC = baseC != null ? Math.round(baseC * servings * 10) / 10 : null;
  const scaledF = baseF != null ? Math.round(baseF * servings * 10) / 10 : null;

  const logCalories =
    meta?.calories != null && meta.calories > 0
      ? Math.round(meta.calories * servings)
      : initialKcal != null && initialKcal > 0
        ? Math.round(initialKcal * servings)
        : null;

  const ingredientChips = useMemo(() => {
    const fromMeta = meta?.ingredients?.length ? meta.ingredients : [];
    return fromMeta;
  }, [meta?.ingredients]);

  const healthScore = useMemo(
    () => computeRecipeHealthScore(baseP, baseC, baseF, ingredientChips),
    [baseP, baseC, baseF, ingredientChips]
  );

  const openRecipeInSafari = useCallback(() => {
    if (logCalories != null) {
      pendingCookAfterSafariRef.current = {
        title,
        calories: logCalories,
        proteinG: scaledP ?? undefined,
        carbsG: scaledC ?? undefined,
        fatG: scaledF ?? undefined,
      };
    } else {
      pendingCookAfterSafariRef.current = null;
    }
    void Linking.openURL(url);
  }, [url, logCalories, title, scaledP, scaledC, scaledF]);

  const dismissCookSheet = useCallback(() => {
    setCookSheetPayload(null);
  }, []);

  const dataRemote = chefcamDataBackendConfigured();
  const isFavorite = favoriteKeyForUrl(url);

  const onToggleFavorite = useCallback(() => {
    if (!dataRemote) return;
    const fav = favoriteKeyForUrl(url);
    void toggleFavoriteRecipe(
      {
        title,
        url,
        source: siteLabel,
        image:
          meta?.imageUrl && /^https:\/\//i.test(meta.imageUrl)
            ? meta.imageUrl
            : initialImage && /^https:\/\//i.test(initialImage.trim())
              ? initialImage.trim()
              : undefined,
        rating: undefined,
        calories: scaledCalories ?? undefined,
      },
      fav ? 'remove' : 'add'
    );
  }, [
    dataRemote,
    favoriteKeyForUrl,
    initialImage,
    meta?.imageUrl,
    scaledCalories,
    siteLabel,
    title,
    toggleFavoriteRecipe,
    url,
  ]);

  const onShare = useCallback(async () => {
    try {
      await Share.share({ message: `${title}\n${url}`, url });
    } catch {
      /* user dismissed */
    }
  }, [title, url]);

  const onConfirmCookLog = useCallback(() => {
    if (!cookSheetPayload) return;
    addNutrition({
      calories: cookSheetPayload.calories,
      protein: cookSheetPayload.proteinG,
      carbs: cookSheetPayload.carbsG,
      fat: cookSheetPayload.fatG,
    });
    const shortTitle =
      cookSheetPayload.title.length > 42
        ? `${cookSheetPayload.title.slice(0, 40)}…`
        : cookSheetPayload.title;
    showToast(
      `Logged ${cookSheetPayload.calories.toLocaleString()} calories from ${shortTitle}`
    );
    setCookSheetPayload(null);
  }, [addNutrition, cookSheetPayload, showToast]);

  const openServingsEditor = useCallback(() => {
    setServingsDraft(String(servings));
    setServingsModal(true);
  }, [servings]);

  const applyServings = useCallback(() => {
    const raw = parseFloat(servingsDraft.replace(',', '.'));
    const n = Number.isFinite(raw) && raw > 0 ? raw : 1;
    const next = Math.max(0.25, Math.min(24, Math.round(n * 100) / 100));
    setServings(next);
    setServingsModal(false);
  }, [servingsDraft]);

  const onFixSubmit = useCallback(() => {
    setFixModal(false);
    setFixNote('');
    showToast('Thanks — we use page data when publishers expose it clearly.');
  }, [showToast]);

  const footerPad = Math.max(insets.bottom, 16) + 8;

  return (
    <View style={styles.root}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        bounces
        contentContainerStyle={{
          paddingBottom: footerPad + FOOTER_EXTRA,
        }}
      >
        <View style={[styles.hero, { height: HERO_H }]}>
          <RecipeCoverImage
            pageUrl={url}
            fallbackImageUri={fallbackHeroImage}
            style={styles.heroImage}
          />
          <View style={[styles.heroTopBar, { paddingTop: insets.top + 6 }]}>
            <Pressable
              style={styles.circleBtn}
              onPress={() => navigation.goBack()}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Go back"
            >
              <Ionicons name="chevron-back" size={26} color="#FFF" />
            </Pressable>
            <Text style={styles.nutritionLabel}>Nutrition</Text>
            <Pressable
              style={styles.circleBtn}
              onPress={() => void onShare()}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Share recipe"
            >
              <Ionicons name="share-outline" size={22} color="#FFF" />
            </Pressable>
          </View>
        </View>

        <View
          style={[
            styles.card,
            {
              marginTop: -CARD_OVERLAP,
              borderTopLeftRadius: CARD_TOP_RADIUS,
              borderTopRightRadius: CARD_TOP_RADIUS,
            },
          ]}
        >
          <View style={styles.cardTopRow}>
            <Pressable
              style={styles.bookmarkRow}
              onPress={onToggleFavorite}
              disabled={!dataRemote}
              accessibilityRole="button"
              accessibilityLabel={isFavorite ? 'Saved' : 'Save recipe'}
            >
              <Ionicons
                name={isFavorite ? 'bookmark' : 'bookmark-outline'}
                size={18}
                color={dataRemote ? colors.text : colors.textSecondary}
              />
              <Text style={styles.timestampText}>{openedTimeLabel}</Text>
            </Pressable>
            <Pressable
              style={styles.servingPill}
              onPress={openServingsEditor}
              accessibilityRole="button"
              accessibilityLabel="Adjust servings"
            >
              <Text style={styles.servingPillNum}>{servings}</Text>
              <Ionicons name="pencil" size={14} color={colors.text} />
            </Pressable>
          </View>

          {loading ? (
            <View style={styles.loadingRow}>
              <ActivityIndicator color={colors.text} />
              <Text style={styles.loadingText}>Loading nutrition…</Text>
            </View>
          ) : null}

          <Text style={styles.recipeTitle}>{title}</Text>

          <View style={styles.caloriesCard}>
            <View style={styles.caloriesIconWrap}>
              <MaterialCommunityIcons name="fire" size={22} color="#FFF" />
            </View>
            <View style={styles.caloriesTextCol}>
              <Text style={styles.caloriesLabel}>Calories</Text>
              <Text style={styles.caloriesValue}>
                {scaledCalories != null ? scaledCalories.toLocaleString() : '—'}
              </Text>
            </View>
          </View>

          <View style={styles.macroRow}>
            <View style={styles.macroCell}>
              <MaterialCommunityIcons name="food-drumstick" size={20} color={colors.protein} />
              <Text style={styles.macroLabel}>Protein</Text>
              <Text style={styles.macroGrams}>{scaledP != null ? `${scaledP}g` : '—'}</Text>
            </View>
            <View style={styles.macroCell}>
              <MaterialCommunityIcons name="barley" size={20} color={colors.carbs} />
              <Text style={styles.macroLabel}>Carbs</Text>
              <Text style={styles.macroGrams}>{scaledC != null ? `${scaledC}g` : '—'}</Text>
            </View>
            <View style={styles.macroCell}>
              <MaterialCommunityIcons name="peanut-outline" size={20} color={colors.fat} />
              <Text style={styles.macroLabel}>Fats</Text>
              <Text style={styles.macroGrams}>{scaledF != null ? `${scaledF}g` : '—'}</Text>
            </View>
          </View>

          <View style={styles.healthCard}>
            <View style={styles.healthTop}>
              <MaterialCommunityIcons name="heart" size={22} color="#FF6B9D" />
              <Text style={styles.healthLabel}>Health Score</Text>
              <Text style={styles.healthScoreText}>
                {healthScore}
                <Text style={styles.healthScoreOut}>/10</Text>
              </Text>
            </View>
            <View style={styles.healthTrack}>
              <View
                style={[styles.healthFill, { width: `${(healthScore / 10) * 100}%` }]}
              />
            </View>
          </View>

          {ingredientChips.length > 0 ? (
            <>
              <Text style={styles.ingredientsHeading}>Ingredients</Text>
              <View style={styles.chipWrap}>
                {ingredientChips.map((line, i) => (
                  <View key={`${i}-${line.slice(0, 24)}`} style={styles.chip}>
                    <Text style={styles.chipText} numberOfLines={2}>
                      {line}
                    </Text>
                  </View>
                ))}
              </View>
            </>
          ) : null}

          <Pressable
            style={styles.viewSourceLink}
            onPress={openRecipeInSafari}
            accessibilityRole="link"
            accessibilityLabel={`${recipeSearchOutboundLabel(url, siteLabel)} in browser`}
          >
            <Text style={styles.viewSourceText}>
              {recipeSearchOutboundLabel(url, siteLabel)}
            </Text>
            <Ionicons name="open-outline" size={18} color={colors.textSecondary} />
          </Pressable>
        </View>
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: footerPad, paddingTop: 12 }]}>
        <Pressable
          style={styles.fixBtn}
          onPress={() => setFixModal(true)}
          accessibilityRole="button"
          accessibilityLabel="Fix results"
        >
          <MaterialCommunityIcons name="star-four-points" size={20} color={colors.text} />
          <Text style={styles.fixBtnText}>Fix Results</Text>
        </Pressable>
        <Pressable
          style={styles.doneBtn}
          onPress={() => navigation.goBack()}
          accessibilityRole="button"
          accessibilityLabel="Done"
        >
          <Text style={styles.doneBtnText}>Done</Text>
        </Pressable>
      </View>

      <Modal
        visible={servingsModal}
        transparent
        animationType="fade"
        onRequestClose={() => setServingsModal(false)}
      >
        <View style={styles.modalRoot}>
          <Pressable style={styles.modalBackdrop} onPress={() => setServingsModal(false)} />
          <View style={[styles.modalCard, { marginBottom: insets.bottom + 24 }]}>
            <Text style={styles.modalTitle}>Servings</Text>
            <TextInput
              style={styles.modalInput}
              value={servingsDraft}
              onChangeText={setServingsDraft}
              keyboardType="decimal-pad"
              placeholder="1"
              placeholderTextColor={colors.textSecondary}
            />
            <View style={styles.modalActions}>
              <Pressable style={styles.modalGhost} onPress={() => setServingsModal(false)}>
                <Text style={styles.modalGhostText}>Cancel</Text>
              </Pressable>
              <Pressable style={styles.modalPrimary} onPress={applyServings}>
                <Text style={styles.modalPrimaryText}>Apply</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      <Modal
        visible={fixModal}
        transparent
        animationType="fade"
        onRequestClose={() => setFixModal(false)}
      >
        <View style={styles.modalRoot}>
          <Pressable style={styles.modalBackdrop} onPress={() => setFixModal(false)} />
          <View style={[styles.modalCard, { marginBottom: insets.bottom + 24 }]}>
            <Text style={styles.modalTitle}>What looks off?</Text>
            <Text style={styles.modalHint}>
              Nutrition is read from the recipe page when available. Tell us what is wrong.
            </Text>
            <TextInput
              style={[styles.modalInput, styles.modalMultiline]}
              value={fixNote}
              onChangeText={setFixNote}
              placeholder="Optional note"
              placeholderTextColor={colors.textSecondary}
              multiline
            />
            <View style={styles.modalActions}>
              <Pressable style={styles.modalGhost} onPress={() => setFixModal(false)}>
                <Text style={styles.modalGhostText}>Cancel</Text>
              </Pressable>
              <Pressable style={styles.modalPrimary} onPress={onFixSubmit}>
                <Text style={styles.modalPrimaryText}>Submit</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      <Modal
        visible={cookSheetPayload != null}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={dismissCookSheet}
      >
        <View style={styles.sheetRoot} pointerEvents="box-none">
          <Pressable style={styles.sheetBackdrop} onPress={dismissCookSheet} />
          <View
            style={[
              styles.sheetCard,
              { paddingBottom: Math.max(insets.bottom, 20) + 8 },
            ]}
          >
            <Text style={styles.sheetHeading}>Did you cook this?</Text>
            <Text style={styles.sheetRecipeTitle} numberOfLines={3}>
              {cookSheetPayload?.title}
            </Text>
            {cookSheetPayload != null ? (
              <Text style={styles.sheetCalories}>
                {cookSheetPayload.calories.toLocaleString()} calories
              </Text>
            ) : null}

            <Pressable
              style={styles.sheetPrimaryBtn}
              onPress={onConfirmCookLog}
              accessibilityRole="button"
              accessibilityLabel="Yes, log this recipe"
            >
              <Text style={styles.sheetPrimaryBtnText}>Yes, Log It</Text>
            </Pressable>
            <Pressable
              style={styles.sheetSecondaryBtn}
              onPress={dismissCookSheet}
              accessibilityRole="button"
              accessibilityLabel="No, do not log"
            >
              <Text style={styles.sheetSecondaryBtnText}>No</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {ToastView}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  hero: {
    width: SCREEN_W,
    backgroundColor: '#111',
  },
  heroImage: {
    ...StyleSheet.absoluteFillObject,
    width: SCREEN_W,
    height: '100%',
  },
  heroTopBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
  },
  circleBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(0,0,0,0.38)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  nutritionLabel: {
    flex: 1,
    textAlign: 'center',
    fontSize: 17,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: 0.3,
    textShadowColor: 'rgba(0,0,0,0.55)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 8,
  },
  card: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 22,
    paddingTop: 20,
    paddingBottom: 28,
    minHeight: 120,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 18,
  },
  bookmarkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  timestampText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#AEAEB2',
  },
  servingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 20,
    borderWidth: 1.5,
    borderColor: '#111111',
    backgroundColor: '#FFFFFF',
  },
  servingPillNum: {
    fontSize: 16,
    fontWeight: '800',
    color: '#111111',
    minWidth: 18,
    textAlign: 'center',
  },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 16,
  },
  loadingText: {
    fontSize: 14,
    color: colors.textSecondary,
    fontWeight: '600',
  },
  recipeTitle: {
    fontSize: 26,
    fontWeight: '800',
    color: '#111111',
    letterSpacing: -0.5,
    lineHeight: 32,
    marginBottom: 20,
  },
  caloriesCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F2F2F7',
    borderRadius: 18,
    paddingVertical: 18,
    paddingHorizontal: 16,
    marginBottom: 14,
    gap: 14,
  },
  caloriesIconWrap: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#111111',
    alignItems: 'center',
    justifyContent: 'center',
  },
  caloriesTextCol: {
    flex: 1,
  },
  caloriesLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: '#636366',
    marginBottom: 4,
  },
  caloriesValue: {
    fontSize: 34,
    fontWeight: '800',
    color: '#111111',
    letterSpacing: -1,
  },
  macroRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 18,
  },
  macroCell: {
    flex: 1,
    backgroundColor: '#F2F2F7',
    borderRadius: 16,
    paddingVertical: 14,
    paddingHorizontal: 8,
    alignItems: 'center',
    gap: 6,
  },
  macroLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: '#8E8E93',
  },
  macroGrams: {
    fontSize: 17,
    fontWeight: '800',
    color: '#111111',
  },
  healthCard: {
    backgroundColor: '#F2F2F7',
    borderRadius: 18,
    padding: 16,
    marginBottom: 22,
  },
  healthTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 12,
  },
  healthLabel: {
    flex: 1,
    fontSize: 16,
    fontWeight: '800',
    color: '#111111',
  },
  healthScoreText: {
    fontSize: 18,
    fontWeight: '800',
    color: '#111111',
  },
  healthScoreOut: {
    fontSize: 14,
    fontWeight: '700',
    color: '#8E8E93',
  },
  healthTrack: {
    height: 8,
    borderRadius: 4,
    backgroundColor: '#E5E5EA',
    overflow: 'hidden',
  },
  healthFill: {
    height: '100%',
    borderRadius: 4,
    backgroundColor: '#34C759',
  },
  ingredientsHeading: {
    fontSize: 18,
    fontWeight: '800',
    color: '#111111',
    marginBottom: 12,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 20,
  },
  chip: {
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 20,
    backgroundColor: '#F2F2F7',
    maxWidth: '100%',
  },
  chipText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#3A3A3C',
  },
  viewSourceLink: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
  },
  viewSourceText: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  footer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    gap: 12,
    paddingHorizontal: 20,
    backgroundColor: '#FFFFFF',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#E5E5EA',
  },
  fixBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 54,
    borderRadius: 27,
    borderWidth: 1.5,
    borderColor: '#111111',
    backgroundColor: '#FFFFFF',
  },
  fixBtnText: {
    fontSize: 16,
    fontWeight: '800',
    color: '#111111',
  },
  doneBtn: {
    flex: 1,
    height: 54,
    borderRadius: 27,
    backgroundColor: '#111111',
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneBtnText: {
    fontSize: 16,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  modalRoot: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  modalBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: colors.overlay,
  },
  modalCard: {
    marginHorizontal: 20,
    backgroundColor: '#FFF',
    borderRadius: 20,
    padding: 20,
    maxWidth: 520,
    alignSelf: 'center',
    width: SCREEN_W - 40,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#111',
    marginBottom: 8,
  },
  modalHint: {
    fontSize: 14,
    color: colors.textSecondary,
    lineHeight: 20,
    marginBottom: 12,
  },
  modalInput: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    color: colors.text,
    marginBottom: 16,
  },
  modalMultiline: {
    minHeight: 88,
    textAlignVertical: 'top',
  },
  modalActions: {
    flexDirection: 'row',
    gap: 10,
    justifyContent: 'flex-end',
  },
  modalGhost: {
    paddingVertical: 12,
    paddingHorizontal: 18,
  },
  modalGhostText: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  modalPrimary: {
    backgroundColor: '#111',
    paddingVertical: 12,
    paddingHorizontal: 22,
    borderRadius: 14,
  },
  modalPrimaryText: {
    color: '#FFF',
    fontSize: 16,
    fontWeight: '800',
  },
  sheetRoot: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheetBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: colors.overlay,
  },
  sheetCard: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 24,
    paddingTop: 28,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -6 },
    shadowOpacity: 0.12,
    shadowRadius: 20,
    elevation: 24,
  },
  sheetHeading: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 1,
    textAlign: 'center',
    marginBottom: 10,
  },
  sheetRecipeTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: colors.text,
    textAlign: 'center',
    letterSpacing: -0.4,
    lineHeight: 28,
    marginBottom: 8,
  },
  sheetCalories: {
    fontSize: 17,
    fontWeight: '700',
    color: colors.accentOrange,
    textAlign: 'center',
    marginBottom: 28,
  },
  sheetPrimaryBtn: {
    backgroundColor: colors.text,
    paddingVertical: 18,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 56,
    marginBottom: 12,
  },
  sheetPrimaryBtnText: {
    color: '#FFF',
    fontSize: 17,
    fontWeight: '800',
  },
  sheetSecondaryBtn: {
    backgroundColor: '#E8E8ED',
    paddingVertical: 18,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 56,
  },
  sheetSecondaryBtnText: {
    color: colors.text,
    fontSize: 17,
    fontWeight: '700',
  },
});
