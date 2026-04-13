import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Pressable, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useOnboardingDraft } from '../../context/OnboardingDraftContext';
import type { OnboardingStackParamList } from '../../navigation/types';
import { OnboardingProgress } from './OnboardingProgress';
import { onboardingStyles } from './onboardingStyles';

type Nav = NativeStackNavigationProp<OnboardingStackParamList, 'OnboardHeight'>;

export function OnboardHeightScreen({ navigation }: { navigation: Nav }) {
  const insets = useSafeAreaInsets();
  const { draft, setDraft } = useOnboardingDraft();

  return (
    <View style={[onboardingStyles.screen, { paddingTop: insets.top + 12 }]}>
      <OnboardingProgress step={2} />
      <Text style={onboardingStyles.title}>How tall are you?</Text>
      <Text style={onboardingStyles.subtitle}>Height in centimeters (cm).</Text>
      <TextInput
        style={onboardingStyles.input}
        placeholder="e.g. 175"
        placeholderTextColor="#AEAEB2"
        value={draft.heightCm}
        onChangeText={(t) => setDraft({ heightCm: t.replace(/[^0-9]/g, '') })}
        keyboardType="number-pad"
        maxLength={3}
      />
      <Pressable
        style={onboardingStyles.primaryBtn}
        onPress={() => navigation.navigate('OnboardWeight')}
      >
        <Text style={onboardingStyles.primaryBtnText}>Continue</Text>
      </Pressable>
    </View>
  );
}
