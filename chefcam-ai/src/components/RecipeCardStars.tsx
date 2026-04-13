import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors } from '../theme/colors';

type Props = {
  rating: number;
  /** Compact row for list cards */
  compact?: boolean;
};

export function RecipeCardStars({ rating, compact = true }: Props) {
  const size = compact ? 13 : 18;
  const clamped = Math.min(4.9, Math.max(4.2, rating));
  const full = Math.floor(clamped + 1e-6);
  const frac = clamped - full;
  const cells: ReactNode[] = [];
  for (let i = 0; i < 5; i++) {
    if (i < full) {
      cells.push(
        <MaterialCommunityIcons key={i} name="star" size={size} color="#FFB800" />
      );
    } else if (i === full && frac >= 0.35) {
      cells.push(
        <MaterialCommunityIcons
          key={i}
          name="star-half-full"
          size={size}
          color="#FFB800"
        />
      );
    } else {
      cells.push(
        <MaterialCommunityIcons
          key={i}
          name="star-outline"
          size={size}
          color="#D1D1D6"
        />
      );
    }
  }
  return (
    <View style={styles.row}>
      <View style={styles.stars}>{cells}</View>
      <Text style={[styles.num, compact && styles.numCompact]}>
        {clamped.toFixed(1)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  stars: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 1,
  },
  num: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.text,
    fontVariant: ['tabular-nums'],
  },
  numCompact: {
    fontSize: 12,
  },
});
