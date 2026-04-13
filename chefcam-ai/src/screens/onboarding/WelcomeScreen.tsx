import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useOnboardingDraft } from '../../context/OnboardingDraftContext';
import type { OnboardingStackParamList } from '../../navigation/types';
import { onboardingStyles } from './onboardingStyles';

type Nav = NativeStackNavigationProp<OnboardingStackParamList, 'Welcome'>;

export function WelcomeScreen({ navigation }: { navigation: Nav }) {
  const insets = useSafeAreaInsets();
  const { resetDraft } = useOnboardingDraft();

  return (
    <View style={[onboardingStyles.screen, { paddingTop: insets.top + 8 }]}>
      <View style={onboardingStyles.topRow}>
        <View style={onboardingStyles.langPill}>
          <Text style={{ fontSize: 16 }}>🇺🇸</Text>
          <Text style={onboardingStyles.langText}>EN</Text>
        </View>
      </View>

      <View style={phoneStyles.wrap}>
        <View style={phoneStyles.outer}>
          <View style={phoneStyles.inner}>
            <View style={phoneStyles.status}>
              <Text style={phoneStyles.time}>9:41</Text>
            </View>
            <View style={phoneStyles.cameraArea}>
              <Image
                source={{
                  uri: 'https://images.unsplash.com/photo-1525351484163-7529414344d8?w=400&q=80',
                }}
                style={phoneStyles.food}
              />
              <View style={phoneStyles.reticle}>
                <View style={[phoneStyles.corner, phoneStyles.tl]} />
                <View style={[phoneStyles.corner, phoneStyles.tr]} />
                <View style={[phoneStyles.corner, phoneStyles.bl]} />
                <View style={[phoneStyles.corner, phoneStyles.br]} />
              </View>
            </View>
            <View style={phoneStyles.dock}>
              <Text style={phoneStyles.dockText}>Scan fridge</Text>
            </View>
          </View>
        </View>
      </View>

      <Text style={phoneStyles.headline1}>Fridge scanning</Text>
      <Text style={phoneStyles.headline2}>made easy</Text>

      <Pressable
        style={[onboardingStyles.primaryBtn, { marginTop: 32 }]}
        onPress={() => navigation.navigate('OnboardName')}
      >
        <Text style={onboardingStyles.primaryBtnText}>Get Started</Text>
      </Pressable>

      <Pressable
        onPress={() => {
          resetDraft();
          navigation.navigate('Auth', {
            mode: 'signin',
            fromOnboarding: false,
          });
        }}
      >
        <Text style={onboardingStyles.secondaryText}>
          Already have an account?{' '}
          <Text style={onboardingStyles.secondaryBold}>Sign In</Text>
        </Text>
      </Pressable>
    </View>
  );
}

const phoneStyles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    marginVertical: 20,
  },
  outer: {
    width: 200,
    height: 400,
    borderRadius: 36,
    backgroundColor: '#111',
    padding: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.25,
    shadowRadius: 20,
    elevation: 16,
  },
  inner: {
    flex: 1,
    borderRadius: 28,
    overflow: 'hidden',
    backgroundColor: '#000',
  },
  status: {
    paddingTop: 10,
    paddingHorizontal: 16,
  },
  time: {
    color: '#FFF',
    fontSize: 12,
    fontWeight: '600',
  },
  cameraArea: {
    flex: 1,
    position: 'relative',
  },
  food: {
    width: '100%',
    height: '100%',
    position: 'absolute',
    opacity: 0.85,
  },
  reticle: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'center',
    alignItems: 'center',
  },
  corner: {
    position: 'absolute',
    width: 36,
    height: 36,
    borderColor: '#FFF',
  },
  tl: {
    top: '28%',
    left: '18%',
    borderTopWidth: 3,
    borderLeftWidth: 3,
  },
  tr: {
    top: '28%',
    right: '18%',
    borderTopWidth: 3,
    borderRightWidth: 3,
  },
  bl: {
    bottom: '32%',
    left: '18%',
    borderBottomWidth: 3,
    borderLeftWidth: 3,
  },
  br: {
    bottom: '32%',
    right: '18%',
    borderBottomWidth: 3,
    borderRightWidth: 3,
  },
  dock: {
    position: 'absolute',
    bottom: 16,
    left: 16,
    right: 16,
    backgroundColor: 'rgba(255,255,255,0.95)',
    borderRadius: 20,
    paddingVertical: 10,
    alignItems: 'center',
  },
  dockText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#111',
  },
  headline1: {
    fontSize: 34,
    fontWeight: '800',
    color: '#111',
    textAlign: 'center',
    letterSpacing: -1,
  },
  headline2: {
    fontSize: 34,
    fontWeight: '800',
    color: '#111',
    textAlign: 'center',
    letterSpacing: -1,
    marginBottom: 8,
  },
});
