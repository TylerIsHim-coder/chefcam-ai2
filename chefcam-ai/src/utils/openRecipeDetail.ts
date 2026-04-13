import type { NavigationProp, ParamListBase } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Alert } from 'react-native';
import type { MainStackParamList, RecipeDetailParams } from '../navigation/types';
import {
  isLikelyPublisherSearchUrl,
  isLikelySearchEngineResultsUrl,
} from './recipeSiteSearchUrl';

/**
 * Opens the stack `RecipeDetail` screen from a tab or nested navigator.
 * Blocks Google/site search URLs so taps only open real recipe articles.
 */
export function openRecipeDetail(
  navigation: NavigationProp<ParamListBase>,
  params: RecipeDetailParams
): void {
  const u = typeof params.url === 'string' ? params.url.trim() : '';
  if (!/^https:\/\//i.test(u)) {
    Alert.alert(
      'Recipe link unavailable',
      'We could not find a direct link to this recipe. Try generating suggestions again.'
    );
    return;
  }
  if (isLikelySearchEngineResultsUrl(u) || isLikelyPublisherSearchUrl(u)) {
    Alert.alert(
      'Recipe link unavailable',
      'This would open a search page, not the recipe. Try generating suggestions again.'
    );
    return;
  }
  const next: RecipeDetailParams = { ...params, url: u };
  const parent = navigation.getParent?.();
  if (parent) {
    (parent as NativeStackNavigationProp<MainStackParamList>).navigate('RecipeDetail', next);
    return;
  }
  (navigation as NativeStackNavigationProp<MainStackParamList>).navigate('RecipeDetail', next);
}
