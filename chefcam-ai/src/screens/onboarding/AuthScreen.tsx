import { Ionicons } from '@expo/vector-icons';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RouteProp } from '@react-navigation/native';
import { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../context/AuthContext';
import { useOnboardingDraft } from '../../context/OnboardingDraftContext';
import { supabaseConfigured } from '../../lib/supabase';
import type { OnboardingStackParamList } from '../../navigation/types';
import { onboardingStyles } from './onboardingStyles';

type Nav = NativeStackNavigationProp<OnboardingStackParamList, 'Auth'>;
type Route = RouteProp<OnboardingStackParamList, 'Auth'>;

export function AuthScreen({
  navigation,
  route,
}: {
  navigation: Nav;
  route: Route;
}) {
  const insets = useSafeAreaInsets();
  const mode = route.params?.mode ?? 'signup';
  const fromOnboarding = route.params?.fromOnboarding ?? false;
  const isSignIn = mode === 'signin';

  const {
    signInWithEmail,
    signUpWithEmail,
    signInWithGoogle,
    signInWithApple,
    saveOnboardingProfile,
    refreshProfile,
  } = useAuth();
  const { draft, resetDraft } = useOnboardingDraft();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);

  const finishAfterSession = async () => {
    if (fromOnboarding && draft.displayName.trim()) {
      const { error } = await saveOnboardingProfile(draft);
      if (error) {
        Alert.alert('Profile', error.message);
        return;
      }
      resetDraft();
    } else {
      await refreshProfile();
    }
  };

  const onEmailSubmit = async () => {
    if (!email.trim() || !password) {
      Alert.alert('Missing fields', 'Enter email and password.');
      return;
    }
    if (!supabaseConfigured) {
      Alert.alert(
        'Configuration',
        'Add EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY to your .env file.'
      );
      return;
    }
    setBusy(true);
    try {
      if (isSignIn) {
        const { error } = await signInWithEmail(email.trim(), password);
        if (error) {
          Alert.alert('Sign in', error.message);
          return;
        }
        await refreshProfile();
      } else {
        const { error, session: newSession } = await signUpWithEmail(
          email.trim(),
          password
        );
        if (error) {
          Alert.alert('Sign up', error.message);
          return;
        }
        if (newSession && fromOnboarding) {
          await finishAfterSession();
        } else if (!newSession) {
          Alert.alert(
            'Check your inbox',
            'Confirm your email if required, then sign in.'
          );
        }
      }
    } finally {
      setBusy(false);
    }
  };

  const onGoogle = async () => {
    setBusy(true);
    try {
      const { error } = await signInWithGoogle();
      if (error) {
        Alert.alert('Google', error.message);
        return;
      }
      await finishAfterSession();
    } finally {
      setBusy(false);
    }
  };

  const onApple = async () => {
    setBusy(true);
    try {
      const { error } = await signInWithApple();
      if (error) {
        Alert.alert('Apple', error.message);
        return;
      }
      await finishAfterSession();
    } finally {
      setBusy(false);
    }
  };

  const appleAvailable = Platform.OS === 'ios';

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: '#FFF' }}
      contentContainerStyle={[
        onboardingStyles.screen,
        { paddingTop: insets.top + 12, paddingBottom: 40 },
      ]}
      keyboardShouldPersistTaps="handled"
    >
      <Pressable onPress={() => navigation.goBack()} style={styles.backRow}>
        <Ionicons name="chevron-back" size={24} color="#111" />
        <Text style={styles.backText}>Back</Text>
      </Pressable>

      <Text style={onboardingStyles.title}>
        {isSignIn ? 'Welcome back' : 'Create your account'}
      </Text>
      <Text style={onboardingStyles.subtitle}>
        {isSignIn
          ? 'Sign in with email or a provider below.'
          : 'Save your progress and sync across devices.'}
      </Text>

      {!supabaseConfigured ? (
        <View style={styles.warnBox}>
          <Text style={styles.warnText}>
            Supabase is not configured. Copy .env.example to .env and add your
            project URL and anon key.
          </Text>
        </View>
      ) : null}

      <Text style={styles.label}>Email</Text>
      <TextInput
        style={onboardingStyles.input}
        placeholder="you@email.com"
        placeholderTextColor="#AEAEB2"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        keyboardType="email-address"
        autoCorrect={false}
      />

      <Text style={styles.label}>Password</Text>
      <TextInput
        style={onboardingStyles.input}
        placeholder="••••••••"
        placeholderTextColor="#AEAEB2"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
      />

      <Pressable
        style={[onboardingStyles.primaryBtn, { marginTop: 8 }]}
        onPress={onEmailSubmit}
        disabled={busy}
      >
        {busy ? (
          <ActivityIndicator color="#FFF" />
        ) : (
          <Text style={onboardingStyles.primaryBtnText}>
            {isSignIn ? 'Sign In' : 'Continue with email'}
          </Text>
        )}
      </Pressable>

      <View style={styles.dividerRow}>
        <View style={styles.divider} />
        <Text style={styles.dividerText}>or</Text>
        <View style={styles.divider} />
      </View>

      <Pressable
        style={styles.socialBtn}
        onPress={onGoogle}
        disabled={busy || !supabaseConfigured}
      >
        <Ionicons name="logo-google" size={22} color="#111" />
        <Text style={styles.socialText}>Continue with Google</Text>
      </Pressable>

      {appleAvailable ? (
        <Pressable
          style={styles.socialBtn}
          onPress={onApple}
          disabled={busy || !supabaseConfigured}
        >
          <Ionicons name="logo-apple" size={24} color="#111" />
          <Text style={styles.socialText}>Continue with Apple</Text>
        </Pressable>
      ) : (
        <Text style={styles.appleNote}>
          Apple Sign In is available on iOS builds (including Expo Go on iPhone).
        </Text>
      )}

      <Pressable
        onPress={() =>
          navigation.navigate('Auth', {
            mode: isSignIn ? 'signup' : 'signin',
            fromOnboarding,
          })
        }
        style={{ marginTop: 24 }}
      >
        <Text style={onboardingStyles.secondaryText}>
          {isSignIn ? 'Need an account? ' : 'Already have an account? '}
          <Text style={onboardingStyles.secondaryBold}>
            {isSignIn ? 'Sign up' : 'Sign in'}
          </Text>
        </Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  backRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginBottom: 20,
    alignSelf: 'flex-start',
  },
  backText: { fontSize: 16, fontWeight: '600', color: '#111' },
  label: {
    fontSize: 14,
    fontWeight: '600',
    color: '#636366',
    marginBottom: 8,
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginVertical: 20,
  },
  divider: { flex: 1, height: 1, backgroundColor: '#E5E5EA' },
  dividerText: { color: '#8E8E93', fontSize: 14, fontWeight: '600' },
  socialBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    borderWidth: 1,
    borderColor: '#E5E5EA',
    borderRadius: 28,
    paddingVertical: 16,
    marginBottom: 12,
    backgroundColor: '#FAFAFA',
  },
  socialText: { fontSize: 16, fontWeight: '700', color: '#111' },
  appleNote: {
    fontSize: 13,
    color: '#8E8E93',
    textAlign: 'center',
    marginTop: 8,
  },
  warnBox: {
    backgroundColor: '#FFF3CD',
    padding: 12,
    borderRadius: 12,
    marginBottom: 16,
  },
  warnText: { color: '#856404', fontSize: 14, lineHeight: 20 },
});
