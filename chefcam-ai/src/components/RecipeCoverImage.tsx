import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import {
  Image,
  type StyleProp,
  StyleSheet,
  View,
  type ViewStyle,
} from 'react-native';
import { fetchRecipePageImageUrls } from '../utils/fetchOgImage';

type Props = {
  /** Recipe article URL — used to discover images (og → twitter → large body imgs). */
  pageUrl: string;
  /** Optional catalog image tried after all page-derived URLs fail. */
  fallbackImageUri?: string;
  /** When set, tried before scraping the page (e.g. known image URL). */
  primaryImageUri?: string;
  style?: StyleProp<ViewStyle>;
};

function isHttpsImage(uri: string): boolean {
  return /^https:\/\//i.test(uri.trim());
}

function ForkKnifePlaceholder({ style }: { style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[styles.placeholder, style]} accessibilityLabel="No recipe image">
      <MaterialCommunityIcons name="silverware-fork-knife" size={56} color="#B8B8C0" />
    </View>
  );
}

/**
 * Cover photo: tries page images in order (Open Graph → Twitter card → large body &lt;img&gt;s),
 * then optional HTTPS fallback, then a neutral fork/knife placeholder (never a random food photo).
 */
export function RecipeCoverImage({ pageUrl, fallbackImageUri, primaryImageUri, style }: Props) {
  const [candidates, setCandidates] = useState<string[]>([]);
  const [tryIndex, setTryIndex] = useState(0);

  useEffect(() => {
    setTryIndex(0);
    setCandidates([]);
    let cancelled = false;

    void fetchRecipePageImageUrls(pageUrl).then((fromPage) => {
      if (cancelled) return;
      const primary =
        primaryImageUri && isHttpsImage(primaryImageUri) ? [primaryImageUri.trim()] : [];
      const fb =
        fallbackImageUri && isHttpsImage(fallbackImageUri) ? [fallbackImageUri.trim()] : [];
      setCandidates([...primary, ...fromPage, ...fb]);
    });

    return () => {
      cancelled = true;
    };
  }, [pageUrl, fallbackImageUri, primaryImageUri]);

  const uri = tryIndex < candidates.length ? candidates[tryIndex] : null;

  return (
    <View style={[styles.wrap, style]}>
      {uri ? (
        <Image
          key={`${tryIndex}-${uri}`}
          source={{ uri }}
          style={[StyleSheet.absoluteFillObject, styles.img]}
          resizeMode="cover"
          onError={() => setTryIndex((i) => i + 1)}
        />
      ) : (
        <ForkKnifePlaceholder style={StyleSheet.absoluteFillObject} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    overflow: 'hidden',
    backgroundColor: '#E8E8ED',
  },
  img: {
    width: '100%',
    height: '100%',
  },
  placeholder: {
    backgroundColor: '#E8E8ED',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
