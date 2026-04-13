import { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '../theme/colors';

const FOOD_FACTS = [
  'Bananas are berries — strawberries are not.',
  'Apples float in water because they are about 25% air.',
  'Sea salt and table salt taste similar; the main difference is crystal size.',
  'Honey can crystallize over time; gentle warmth brings it back.',
  'Brown eggs and white eggs are the same nutritionally — shell color is breed.',
  'Tomatoes were once classified as vegetables in the U.S. for tariffs.',
  'Iceberg lettuce is mostly water — still great for crunch.',
  'Olive oil smoke points vary by grade; extra-virgin is best for finishing.',
  'Cilantro and coriander seeds come from the same plant.',
  'Freezing bread slows staling better than refrigerating it.',
  'Yogurt cultures can keep working slowly in the fridge for weeks.',
  'Avocados ripen faster next to bananas thanks to ethylene gas.',
];

type Props = {
  visible: boolean;
  /** Optional second line (e.g. web search step) */
  detail?: string;
  /** Live count while web recipe search returns progressive results */
  streamingRecipeCount?: number;
  /** Vision-only pass: shorter expectations (no web recipe work yet) */
  visionOnly?: boolean;
};

export function FridgeProcessingOverlay({
  visible,
  detail,
  streamingRecipeCount,
  visionOnly,
}: Props) {
  const insets = useSafeAreaInsets();
  const [elapsed, setElapsed] = useState(0);
  const [factIndex, setFactIndex] = useState(0);
  const sweep = useRef(new Animated.Value(0)).current;
  const pulse = useRef(new Animated.Value(1)).current;
  const elapsedStartRef = useRef(0);

  useEffect(() => {
    if (!visible) return;
    elapsedStartRef.current = Date.now();
    setElapsed(0);
    setFactIndex(Math.floor(Math.random() * FOOD_FACTS.length));

    /** Wall-clock based so delayed intervals (after long sync work) still show true elapsed time. */
    const tick = setInterval(() => {
      setElapsed((Date.now() - elapsedStartRef.current) / 1000);
    }, 100);

    const factTimer = setInterval(() => {
      setFactIndex((i) => (i + 1) % FOOD_FACTS.length);
    }, 4500);

    const sweepLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(sweep, {
          toValue: 1,
          duration: 1800,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(sweep, {
          toValue: 0,
          duration: 0,
          useNativeDriver: true,
        }),
      ])
    );
    sweepLoop.start();

    const pulseLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1.04,
          duration: 900,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 1,
          duration: 900,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
      ])
    );
    pulseLoop.start();

    return () => {
      clearInterval(tick);
      clearInterval(factTimer);
      sweepLoop.stop();
      pulseLoop.stop();
      sweep.setValue(0);
      pulse.setValue(1);
    };
  }, [visible]);

  if (!visible) {
    return null;
  }

  const sweepTranslate = sweep.interpolate({
    inputRange: [0, 1],
    outputRange: [-140, 140],
  });

  return (
    <View
      style={[
        styles.root,
        {
          paddingTop: insets.top,
          paddingBottom: Math.max(insets.bottom, 16),
        },
      ]}
    >
      <View style={styles.centerColumn}>
        <Text style={styles.title}>
          {visionOnly ? 'Identifying ingredients…' : 'Scanning ingredients with AI…'}
        </Text>
        {detail ? (
          <Text style={styles.detail}>{detail}</Text>
        ) : null}
        {streamingRecipeCount != null && streamingRecipeCount > 0 ? (
          <Text style={styles.streaming}>
            {streamingRecipeCount} recipe idea{streamingRecipeCount === 1 ? '' : 's'} ready — still
            searching for more…
          </Text>
        ) : null}
        <Text style={styles.sub}>
          {visionOnly
            ? 'This usually takes just a few seconds.'
            : 'This can take up to a couple of minutes on a slow connection.'}
        </Text>

        <Animated.View style={[styles.scanFrame, { transform: [{ scale: pulse }] }]}>
          <View style={styles.cornerTL} />
          <View style={styles.cornerTR} />
          <View style={styles.cornerBL} />
          <View style={styles.cornerBR} />
          <View style={styles.scanInner}>
            <View style={styles.scanDash} />
          </View>
          <Animated.View
            style={[styles.sweepLine, { transform: [{ translateX: sweepTranslate }] }]}
          />
        </Animated.View>

        <Text style={styles.timer}>
          Time elapsed: {elapsed.toFixed(1)}s
        </Text>
      </View>

      <View style={styles.factFooter}>
        <View style={styles.factBox}>
          <Text style={styles.factLabel}>Did you know?</Text>
          <Text style={styles.factText}>{FOOD_FACTS[factIndex]}</Text>
        </View>
      </View>
    </View>
  );
}

const FRAME = 200;

const styles = StyleSheet.create({
  root: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#FFFFFF',
    zIndex: 60,
    paddingHorizontal: 28,
  },
  centerColumn: {
    flex: 1,
    width: '100%',
    justifyContent: 'center',
    alignItems: 'center',
  },
  title: {
    fontSize: 20,
    fontWeight: '700',
    color: colors.text,
    textAlign: 'center',
    width: '100%',
  },
  detail: {
    marginTop: 8,
    fontSize: 14,
    fontWeight: '600',
    color: colors.accentBlue,
    textAlign: 'center',
    lineHeight: 20,
    paddingHorizontal: 12,
    width: '100%',
  },
  streaming: {
    marginTop: 8,
    fontSize: 14,
    fontWeight: '600',
    color: colors.text,
    textAlign: 'center',
    lineHeight: 20,
    paddingHorizontal: 12,
    width: '100%',
  },
  sub: {
    marginTop: 10,
    fontSize: 14,
    color: colors.textSecondary,
    textAlign: 'center',
    lineHeight: 20,
    width: '100%',
  },
  scanFrame: {
    width: FRAME,
    height: FRAME,
    marginTop: 28,
    marginBottom: 20,
    borderRadius: 20,
    borderWidth: 2,
    borderColor: colors.text,
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  scanInner: {
    width: 72,
    height: 72,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: colors.border,
    justifyContent: 'center',
    alignItems: 'center',
  },
  scanDash: {
    width: 28,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.text,
    opacity: 0.35,
  },
  sweepLine: {
    position: 'absolute',
    left: '50%',
    marginLeft: -1,
    width: 2,
    height: FRAME - 24,
    backgroundColor: colors.accentOrange,
    opacity: 0.85,
  },
  cornerTL: {
    position: 'absolute',
    top: 10,
    left: 10,
    width: 22,
    height: 22,
    borderTopWidth: 3,
    borderLeftWidth: 3,
    borderColor: colors.text,
    borderTopLeftRadius: 4,
  },
  cornerTR: {
    position: 'absolute',
    top: 10,
    right: 10,
    width: 22,
    height: 22,
    borderTopWidth: 3,
    borderRightWidth: 3,
    borderColor: colors.text,
    borderTopRightRadius: 4,
  },
  cornerBL: {
    position: 'absolute',
    bottom: 10,
    left: 10,
    width: 22,
    height: 22,
    borderBottomWidth: 3,
    borderLeftWidth: 3,
    borderColor: colors.text,
    borderBottomLeftRadius: 4,
  },
  cornerBR: {
    position: 'absolute',
    bottom: 10,
    right: 10,
    width: 22,
    height: 22,
    borderBottomWidth: 3,
    borderRightWidth: 3,
    borderColor: colors.text,
    borderBottomRightRadius: 4,
  },
  timer: {
    fontSize: 15,
    fontVariant: ['tabular-nums'],
    color: colors.textSecondary,
    fontWeight: '600',
    textAlign: 'center',
  },
  factFooter: {
    width: '100%',
  },
  factBox: {
    paddingVertical: 16,
    paddingHorizontal: 16,
    borderRadius: 14,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
  },
  factLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textSecondary,
    marginBottom: 6,
    letterSpacing: 0.3,
  },
  factText: {
    fontSize: 15,
    color: colors.text,
    lineHeight: 22,
    fontWeight: '500',
  },
});
