import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Pressable, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useOnboardingDraft } from '../../context/OnboardingDraftContext';
import type { OnboardingStackParamList } from '../../navigation/types';
import { OnboardingProgress } from './OnboardingProgress';
import { onboardingStyles } from './onboardingStyles';

type Nav = NativeStackNavigationProp<OnboardingStackParamList, 'OnboardWeight'>;

export function OnboardWeightScreen({ navigation }: { navigation: Nav }) {
  const insets = useSafeAreaInsets();
  const { draft, setDraft } = useOnboardingDraft();

  return (
    <View style={[onboardingStyles.screen, { paddingTop: insets.top + 12 }]}>
      <OnboardingProgress step={3} />
      <Text style={onboardingStyles.title}>{`What's your weight?`}</Text>
      <Text style={onboardingStyles.subtitle}>In kilograms (kg).</Text>
      <TextInput
        style={onboardingStyles.input}
        placeholder="e.g. 70"
        placeholderTextColor="#AEAEB2"
        value={draft.weightKg}
        onChangeText={(t) => setDraft({ weightKg: t.replace(/[^0-9.]/g, '') })}
        keyboardType="decimal-pad"
        maxLength={5}
      />
      <Pressable
        style={onboardingStyles.primaryBtn}
        onPress={() => navigation.navigate('OnboardActivity')}
      >
        <Text style={onboardingStyles.primaryBtnText}>Continue</Text>
      </Pressable>
    </View>
  );
}
