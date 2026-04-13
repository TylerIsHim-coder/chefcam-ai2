import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { Fragment } from 'react';
import {
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '../theme/colors';

export function CustomTabBar({
  state,
  descriptors,
  navigation,
}: BottomTabBarProps) {
  const insets = useSafeAreaInsets();

  const openScan = () => {
    const stackNav = navigation.getParent();
    if (stackNav?.navigate) {
      stackNav.navigate('Scan');
      return;
    }
    // Some layouts expose Scan on the same navigator reference
    (navigation as { navigate: (name: string) => void }).navigate('Scan');
  };

  return (
    <View
      style={[
        styles.wrapper,
        { paddingBottom: Math.max(insets.bottom, 12) },
      ]}
    >
      <View style={styles.bar}>
        {state.routes.map((route, index) => {
          const { options } = descriptors[route.key];
          const label =
            options.tabBarLabel !== undefined
              ? String(options.tabBarLabel)
              : options.title !== undefined
                ? options.title
                : route.name;

          const isFocused = state.index === index;

          const onPress = () => {
            const event = navigation.emit({
              type: 'tabPress',
              target: route.key,
              canPreventDefault: true,
            });
            if (!isFocused && !event.defaultPrevented) {
              navigation.navigate(route.name);
            }
          };

          const iconColor = isFocused ? colors.text : colors.textSecondary;
          const icon = (() => {
            switch (route.name) {
              case 'Home':
                return (
                  <Ionicons
                    name={isFocused ? 'home' : 'home-outline'}
                    size={22}
                    color={iconColor}
                  />
                );
              case 'Progress':
                return (
                  <Ionicons
                    name={isFocused ? 'bar-chart' : 'bar-chart-outline'}
                    size={22}
                    color={iconColor}
                  />
                );
              case 'Recipes':
                return (
                  <MaterialCommunityIcons
                    name="chef-hat"
                    size={24}
                    color={iconColor}
                  />
                );
              case 'Profile':
                return (
                  <Ionicons
                    name={isFocused ? 'person' : 'person-outline'}
                    size={22}
                    color={iconColor}
                  />
                );
              default:
                return null;
            }
          })();

          return (
            <Fragment key={route.key}>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityState={isFocused ? { selected: true } : {}}
                accessibilityLabel={options.tabBarAccessibilityLabel}
                onPress={onPress}
                style={styles.tabSlot}
              >
                {icon}
                <Text
                  style={[
                    styles.tabLabel,
                    { color: isFocused ? colors.text : colors.textSecondary },
                  ]}
                >
                  {label}
                </Text>
              </TouchableOpacity>
              {index === 1 ? (
                <View style={{ width: FAB_OUTER - 8 }} />
              ) : null}
            </Fragment>
          );
        })}
      </View>

      <TouchableOpacity
        style={styles.fabOuter}
        activeOpacity={0.88}
        onPress={openScan}
        accessibilityLabel="Open camera to scan fridge or log a meal"
      >
        <View style={styles.fabInner}>
          <Ionicons name="camera" size={27} color="#FFFFFF" />
        </View>
      </TouchableOpacity>
    </View>
  );
}

const FAB_OUTER = 76;
const FAB_INNER = 62;

const styles = StyleSheet.create({
  wrapper: {
    position: 'relative',
    alignItems: 'center',
    backgroundColor: 'transparent',
  },
  bar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    marginHorizontal: 16,
    paddingHorizontal: 8,
    paddingTop: 12,
    paddingBottom: 10,
    minHeight: 64,
    width: '100%',
    maxWidth: 420,
    alignSelf: 'center',
    backgroundColor: colors.surface,
    borderRadius: 28,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.08,
        shadowRadius: 12,
      },
      android: { elevation: 6 },
    }),
  },
  tabSlot: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-end',
    paddingBottom: 2,
    gap: 4,
  },
  tabLabel: {
    fontSize: 10,
    fontWeight: '600',
    letterSpacing: 0.2,
  },
  fabOuter: {
    position: 'absolute',
    width: FAB_OUTER,
    height: FAB_OUTER,
    borderRadius: FAB_OUTER / 2,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    top: -36,
    alignSelf: 'center',
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.22,
        shadowRadius: 14,
      },
      android: { elevation: 12 },
    }),
  },
  fabInner: {
    width: FAB_INNER,
    height: FAB_INNER,
    borderRadius: FAB_INNER / 2,
    backgroundColor: colors.text,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
