import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useAuth } from '../context/AuthContext';
import { supabaseConfigured } from '../lib/supabase';
import { MainAppNavigator } from './MainAppNavigator';
import { OnboardingNavigator } from './OnboardingNavigator';

/**
 * Dashboard (main tabs) opens first by default.
 * Set EXPO_PUBLIC_ONBOARDING_GATE=true to require Welcome → profile → auth until the user
 * is signed in and onboarding_completed (needs Supabase keys).
 */
const onboardingGateEnabled = process.env.EXPO_PUBLIC_ONBOARDING_GATE === 'true';

export function RootNavigator() {
  const { session, profile, initializing } = useAuth();

  if (!onboardingGateEnabled) {
    return <MainAppNavigator />;
  }

  if (!supabaseConfigured) {
    return <OnboardingNavigator />;
  }

  if (initializing) {
    return (
      <View style={styles.splash}>
        <ActivityIndicator size="large" color="#111" />
      </View>
    );
  }

  if (!session) {
    return <OnboardingNavigator />;
  }

  if (!profile) {
    return (
      <View style={styles.splash}>
        <ActivityIndicator size="large" color="#111" />
      </View>
    );
  }

  if (!profile.onboarding_completed) {
    return <OnboardingNavigator />;
  }

  return <MainAppNavigator />;
}

const styles = StyleSheet.create({
  splash: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
