import { useNavigation, useRoute } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RouteProp } from '@react-navigation/native';
import { useEffect, useRef } from 'react';
import {
  ActivityIndicator,
  Alert,
  InteractionManager,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '../context/AppContext';
import type { MainStackParamList } from '../navigation/types';
import { fetchOpenAiRecipeLinks } from '../services/openAiRecipeGeneration';
import { matchRecipesFromIngredients } from '../services/matchRecipes';
import { colors } from '../theme/colors';
import { mergeIngredientsWithPantry } from '../utils/pantryMerge';

export function RecipeFindingScreen() {
  const insets = useSafeAreaInsets();
  const navigation =
    useNavigation<NativeStackNavigationProp<MainStackParamList>>();
  const route = useRoute<RouteProp<MainStackParamList, 'RecipeFinding'>>();
  const { ingredients } = route.params;
  const { setScanResults, setWebRecipeLinks, pantryStapleIds } = useApp();
  const runOnce = useRef(false);

  useEffect(() => {
    if (runOnce.current) return;
    runOnce.current = true;
    let cancelled = false;

    (async () => {
      try {
        await new Promise<void>((resolve) => {
          InteractionManager.runAfterInteractions(() => resolve());
        });
        setWebRecipeLinks([]);
        const merged = mergeIngredientsWithPantry(ingredients, pantryStapleIds);
        const recipes = matchRecipesFromIngredients(merged);
        const { links, timedOut } = await fetchOpenAiRecipeLinks(merged, {
          onProgress: (partial) => {
            if (!cancelled) setWebRecipeLinks(partial);
          },
        });
        if (cancelled) return;
        if (links.length === 0) {
          runOnce.current = false;
          Alert.alert(
            'No recipes yet',
            timedOut
              ? 'Recipe generation stopped after 3 minutes. Check your connection, then try again.'
              : 'No usable recipes were returned. Set EXPO_PUBLIC_CHEFCAM_API_URL (deployed API) or EXPO_PUBLIC_OPENAI_API_KEY in .env and restart Metro.',
            [{ text: 'OK', onPress: () => navigation.goBack() }]
          );
          return;
        }
        setScanResults(ingredients, recipes, links);
        navigation.replace('FridgeRecipeResults');
      } catch (e) {
        runOnce.current = false;
        Alert.alert(
          'Recipe search failed',
          e instanceof Error ? e.message : 'Could not find recipes. Try again.',
          [{ text: 'OK', onPress: () => navigation.goBack() }]
        );
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [ingredients, navigation, pantryStapleIds, setScanResults, setWebRecipeLinks]);

  return (
    <View
      style={[
        styles.root,
        { paddingTop: insets.top + 24, paddingBottom: Math.max(insets.bottom, 24) },
      ]}
    >
      <View style={styles.center}>
        <ActivityIndicator size="large" color={colors.text} animating />
        <Text style={styles.label}>Finding recipes...</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.surface,
    paddingHorizontal: 32,
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 20,
  },
  label: {
    fontSize: 17,
    fontWeight: '600',
    color: colors.textSecondary,
    textAlign: 'center',
  },
});
