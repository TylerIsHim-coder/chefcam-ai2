import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '../context/AppContext';
import type { MainStackParamList } from '../navigation/types';
import { fetchOpenAiRecipeLinks } from '../services/openAiRecipeGeneration';
import { matchRecipesFromIngredients } from '../services/matchRecipes';
import type { FridgeIngredient } from '../types/fridgeIngredient';
import { colors } from '../theme/colors';
import { mergeIngredientsWithPantry } from '../utils/pantryMerge';

export function ManualInputScreen() {
  const insets = useSafeAreaInsets();
  const navigation =
    useNavigation<NativeStackNavigationProp<MainStackParamList>>();
  const { setScanResults, pantryStapleIds, setWebRecipeLinks } = useApp();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);

  const fetchWebWithProgress = useCallback(
    async (merged: FridgeIngredient[]) => {
      setWebRecipeLinks([]);
      const result = await fetchOpenAiRecipeLinks(merged, {
        onProgress: (partial) => {
          setWebRecipeLinks(partial);
        },
      });
      return result;
    },
    [setWebRecipeLinks]
  );

  const onSubmit = () => {
    const seen = new Set<string>();
    const ingredients: FridgeIngredient[] = [];
    for (const raw of text.split(/[,;\n]+/)) {
      const name = raw.trim().toLowerCase();
      if (!name || seen.has(name)) continue;
      seen.add(name);
      ingredients.push({ emoji: '🥘', name });
    }
    if (ingredients.length === 0) return;

    setBusy(true);
    void (async () => {
      try {
        const merged = mergeIngredientsWithPantry(ingredients, pantryStapleIds);
        const recipes = matchRecipesFromIngredients(merged);
        const { links } = await fetchWebWithProgress(merged);
        setWebRecipeLinks(links);
        setScanResults(ingredients, recipes, links);
        navigation.pop(2);
      } catch (e) {
        Alert.alert(
          'Recipes',
          e instanceof Error ? e.message : 'Could not finish recipe search. Try again.'
        );
      } finally {
        setBusy(false);
      }
    })();
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top + 16 }]}>
      <Text style={styles.title}>Ingredients</Text>
      <Text style={styles.sub}>
        List what you have, separated by commas (e.g. salmon, lemon, garlic). Pantry
        staples you saved on Profile count toward matches and web picks.
      </Text>
      <TextInput
        style={styles.input}
        multiline
        placeholder="salmon, asparagus, lemon…"
        placeholderTextColor={colors.textSecondary}
        value={text}
        onChangeText={setText}
        editable={!busy}
      />
      <Pressable
        style={[styles.btn, busy && styles.btnDisabled]}
        onPress={onSubmit}
        disabled={busy}
      >
        {busy ? (
          <ActivityIndicator color="#FFF" />
        ) : (
          <Text style={styles.btnText}>Find recipes</Text>
        )}
      </Pressable>
      <Pressable onPress={() => navigation.goBack()} disabled={busy}>
        <Text style={styles.cancel}>Cancel</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
    paddingHorizontal: 24,
  },
  title: {
    fontSize: 22,
    fontWeight: '800',
    color: colors.text,
    marginBottom: 8,
  },
  sub: {
    fontSize: 15,
    color: colors.textSecondary,
    marginBottom: 20,
    lineHeight: 22,
  },
  input: {
    minHeight: 120,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    padding: 16,
    fontSize: 16,
    color: colors.text,
    backgroundColor: colors.surface,
    textAlignVertical: 'top',
    marginBottom: 24,
  },
  btn: {
    backgroundColor: colors.text,
    paddingVertical: 16,
    borderRadius: 16,
    alignItems: 'center',
    marginBottom: 16,
  },
  btnDisabled: {
    opacity: 0.7,
  },
  btnText: {
    color: '#FFF',
    fontSize: 16,
    fontWeight: '700',
  },
  cancel: {
    textAlign: 'center',
    color: colors.textSecondary,
    fontSize: 16,
  },
});
