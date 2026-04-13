import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  type ActivityLevel,
  useOnboardingDraft,
} from '../../context/OnboardingDraftContext';
import type { OnboardingStackParamList } from '../../navigation/types';
import { OnboardingProgress } from './OnboardingProgress';
import { onboardingStyles } from './onboardingStyles';

type Nav = NativeStackNavigationProp<OnboardingStackParamList, 'OnboardActivity'>;

const OPTIONS: { key: ActivityLevel; label: string; sub: string }[] = [
  { key: 'sedentary', label: 'Sedentary', sub: 'Desk job, little exercise' },
  { key: 'light', label: 'Light', sub: '1–2 workouts / week' },
  { key: 'moderate', label: 'Moderate', sub: '3–4 workouts / week' },
  { key: 'active', label: 'Active', sub: 'Daily training or physical job' },
];

export function OnboardActivityScreen({ navigation }: { navigation: Nav }) {
  const insets = useSafeAreaInsets();
  const { draft, setDraft } = useOnboardingDraft();

  return (
    <View style={[onboardingStyles.screen, { paddingTop: insets.top + 12 }]}>
      <OnboardingProgress step={4} />
      <Text style={onboardingStyles.title}>Activity level</Text>
      <Text style={onboardingStyles.subtitle}>
        We use this to suggest calorie targets later.
      </Text>
      <View style={styles.options}>
        {OPTIONS.map((o) => {
          const selected = draft.activityLevel === o.key;
          return (
            <Pressable
              key={o.key}
              style={[styles.option, selected && styles.optionSelected]}
              onPress={() => setDraft({ activityLevel: o.key })}
            >
              <Text style={[styles.optLabel, selected && styles.optLabelSel]}>
                {o.label}
              </Text>
              <Text style={styles.optSub}>{o.sub}</Text>
            </Pressable>
          );
        })}
      </View>
      <Pressable
        style={onboardingStyles.primaryBtn}
        onPress={() => {
          if (!draft.activityLevel) return;
          navigation.navigate('OnboardCalorieGoal');
        }}
      >
        <Text style={onboardingStyles.primaryBtnText}>Continue</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  options: { gap: 12, marginBottom: 16 },
  option: {
    borderWidth: 1,
    borderColor: '#E5E5EA',
    borderRadius: 16,
    padding: 16,
    backgroundColor: '#FAFAFA',
  },
  optionSelected: {
    borderColor: '#111',
    backgroundColor: '#F2F2F7',
  },
  optLabel: {
    fontSize: 17,
    fontWeight: '700',
    color: '#111',
    marginBottom: 4,
  },
  optLabelSel: { color: '#111' },
  optSub: { fontSize: 14, color: '#636366' },
});
