import type { ReactElement } from 'react';
import { useCallback, useRef, useState } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

type ShowToast = (message: string) => void;

export function useBriefToast(bottomOffset: number): {
  show: ShowToast;
  ToastView: ReactElement | null;
} {
  const insets = useSafeAreaInsets();
  const [message, setMessage] = useState<string | null>(null);
  const opacity = useRef(new Animated.Value(0)).current;
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const show = useCallback(
    (msg: string) => {
      if (hideTimer.current) clearTimeout(hideTimer.current);
      opacity.stopAnimation();
      opacity.setValue(0);
      setMessage(msg);
      Animated.timing(opacity, {
        toValue: 1,
        duration: 200,
        useNativeDriver: true,
      }).start();
      hideTimer.current = setTimeout(() => {
        Animated.timing(opacity, {
          toValue: 0,
          duration: 240,
          useNativeDriver: true,
        }).start(({ finished }) => {
          if (finished) setMessage(null);
        });
      }, 2400);
    },
    [opacity]
  );

  const ToastView =
    message != null ? (
      <Animated.View
        pointerEvents="none"
        style={[
          styles.wrap,
          {
            opacity,
            bottom: insets.bottom + bottomOffset,
          },
        ]}
      >
        <View style={styles.pill}>
          <Text style={styles.text}>{message}</Text>
        </View>
      </Animated.View>
    ) : null;

  return { show, ToastView };
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: 20,
    right: 20,
    alignItems: 'center',
    zIndex: 50,
  },
  pill: {
    backgroundColor: 'rgba(30, 30, 35, 0.92)',
    paddingVertical: 14,
    paddingHorizontal: 20,
    borderRadius: 16,
    maxWidth: '100%',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 12,
  },
  text: {
    color: '#FFF',
    fontSize: 15,
    fontWeight: '700',
    textAlign: 'center',
    letterSpacing: 0.2,
  },
});
