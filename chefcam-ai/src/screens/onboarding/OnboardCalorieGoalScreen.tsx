import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Pressable, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useOnboardingDraft } from '../../context/OnboardingDraftContext';
import type { OnboardingStackParamList } from '../../navigation/types';
import { OnboardingProgress } from './OnboardingProgress';
import { onboardingStyles } from './onboardingStyles';

type Nav = NativeStackNavigationProp<
  OnboardingStackParamList,
  'OnboardCalorieGoal'
>;

export function OnboardCalorieGoalScreen({ navigation }: { navigation: Nav }) {
  const insets = useSafeAreaInsets();
  const { draft, setDraft } = useOnboardingDraft();

  return (
    <View style={[onboardingStyles.screen, { paddingTop: insets.top + 12 }]}>
      <OnboardingProgress step={5} />
      <Text style={onboardingStyles.title}>Daily calorie goal</Text>
      <Text style={onboardingStyles.subtitle}>
        You can change this anytime. Default is 2,400 kcal.
      </Text>
      <TextInput
        style={onboardingStyles.input}
        placeholder="2400"
        placeholderTextColor="#AEAEB2"
        value={draft.calorieGoal}
        onChangeText={(t) => setDraft({ calorieGoal: t.replace(/[^0-9]/g, '') })}
        keyboardType="number-pad"
        maxLength={5}
      />
      <Pressable
        style={onboardingStyles.primaryBtn}
        onPress={() =>
          navigation.navigate('Auth', { mode: 'signup', fromOnboarding: true })
        }
      >
        <Text style={onboardingStyles.primaryBtnText}>Continue</Text>
      </Pressable>
    </View>
  );
}
