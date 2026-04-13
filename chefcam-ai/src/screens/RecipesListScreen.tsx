import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { useNavigation } from '@react-navigation/native';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RecipeCardStars } from '../components/RecipeCardStars';
import { RecipeCoverImage } from '../components/RecipeCoverImage';
import { useApp } from '../context/AppContext';
import type { MainTabParamList } from '../navigation/types';
import { getRecipeCardRating, getWebRecipeCardRating } from '../utils/recipeDisplayRating';
import { openRecipeDetail } from '../utils/openRecipeDetail';
import { colors } from '../theme/colors';

export function RecipesListScreen() {
  const insets = useSafeAreaInsets();
  const tabNav = useNavigation<BottomTabNavigationProp<MainTabParamList>>();
  const { recentRecipes, webRecipeLinks } = useApp();

  return (
    <View style={[styles.root, { paddingTop: insets.top + 16 }]}>
      <Text style={styles.heading}>Recipes for you</Text>
      <Text style={styles.sub}>
        Matched from your latest scan. Tap a card to open the recipe viewer.
      </Text>
      <ScrollView
        contentContainerStyle={styles.list}
        showsVerticalScrollIndicator={false}
      >
        {webRecipeLinks.length > 0 ? (
          <>
            <Text style={styles.webHeading}>From the web (latest scan)</Text>
            {webRecipeLinks.map((link, i) => (
              <Pressable
                key={`${i}-${link.title}-${link.url || 'no-url'}`}
                style={styles.webRow}
                onPress={() =>
                  openRecipeDetail(tabNav, {
                    url: link.url,
                    initialTitle: link.title,
                    initialSource: link.source,
                    initialImage: link.image,
                    initialKcal: link.calories,
                    initialRating: getWebRecipeCardRating(link),
                  })
                }
              >
                <RecipeCoverImage
                  pageUrl={link.url}
                  primaryImageUri={link.image}
                  fallbackImageUri={link.image}
                  style={styles.webThumb}
                />
                <View style={styles.webRowBody}>
                  <Text style={styles.webTitle} numberOfLines={2}>
                    {link.title}
                  </Text>
                  <View style={styles.webStars}>
                    <RecipeCardStars rating={getWebRecipeCardRating(link)} />
                  </View>
                  <Text style={styles.webMeta}>{link.source}</Text>
                  {link.readyInMinutes != null ? (
                    <View style={styles.webTimeRow}>
                      <Ionicons name="time-outline" size={14} color={colors.textSecondary} />
                      <Text style={styles.webTimeText}>{link.readyInMinutes} min</Text>
                    </View>
                  ) : null}
                  {(link.description ?? link.reason) ? (
                    <Text style={styles.webDesc} numberOfLines={2}>
                      {link.description ?? link.reason}
                    </Text>
                  ) : null}
                </View>
              </Pressable>
            ))}
            <Text style={styles.inAppHeading}>In-app matches</Text>
          </>
        ) : null}
        {recentRecipes.map((recipe) => (
          <Pressable
            key={recipe.id}
            style={styles.row}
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
            <RecipeCoverImage
              pageUrl={recipe.url}
              fallbackImageUri={recipe.image}
              style={styles.thumb}
            />
            <View style={styles.rowBody}>
              <Text style={styles.source}>{recipe.source}</Text>
              <Text style={styles.rowTitle} numberOfLines={2}>
                {recipe.title}
              </Text>
              <View style={styles.rowStars}>
                <RecipeCardStars rating={getRecipeCardRating(recipe)} />
              </View>
              <View style={styles.meta}>
                <MaterialCommunityIcons
                  name="fire"
                  size={14}
                  color={colors.accentOrange}
                />
                <Text style={styles.metaText}>{recipe.kcal} kcal</Text>
                <Ionicons
                  name="time-outline"
                  size={14}
                  color={colors.textSecondary}
                  style={{ marginLeft: 10 }}
                />
                <Text style={styles.metaText}>{recipe.time}</Text>
              </View>
            </View>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
    paddingHorizontal: 20,
    paddingBottom: 100,
  },
  heading: {
    fontSize: 24,
    fontWeight: '800',
    color: colors.text,
    marginBottom: 8,
  },
  sub: {
    fontSize: 14,
    color: colors.textSecondary,
    lineHeight: 20,
    marginBottom: 20,
  },
  list: {
    gap: 12,
    paddingBottom: 24,
  },
  webHeading: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.text,
    marginBottom: 10,
  },
  inAppHeading: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.text,
    marginTop: 8,
    marginBottom: 10,
  },
  webRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: 14,
    gap: 12,
    marginBottom: 4,
    borderWidth: 1,
    borderColor: colors.border,
  },
  webThumb: {
    width: 72,
    height: 72,
    borderRadius: 12,
    flexShrink: 0,
  },
  webRowBody: {
    flex: 1,
  },
  webTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.text,
  },
  webStars: {
    marginTop: 6,
  },
  webMeta: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
    marginTop: 4,
  },
  webTimeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 6,
  },
  webTimeText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  webDesc: {
    fontSize: 13,
    color: colors.textSecondary,
    marginTop: 6,
    lineHeight: 18,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: 12,
    gap: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 6,
    elevation: 2,
  },
  thumb: {
    width: 72,
    height: 72,
    borderRadius: 12,
    backgroundColor: colors.border,
  },
  rowBody: {
    flex: 1,
  },
  source: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.5,
    color: colors.textSecondary,
    marginBottom: 4,
  },
  rowTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.text,
    marginBottom: 4,
  },
  rowStars: {
    marginBottom: 6,
  },
  meta: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  metaText: {
    fontSize: 12,
    color: colors.textSecondary,
    marginLeft: 4,
    fontWeight: '600',
  },
});
