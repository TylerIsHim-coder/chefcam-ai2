import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Pressable, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useOnboardingDraft } from '../../context/OnboardingDraftContext';
import type { OnboardingStackParamList } from '../../navigation/types';
import { OnboardingProgress } from './OnboardingProgress';
import { onboardingStyles } from './onboardingStyles';

type Nav = NativeStackNavigationProp<OnboardingStackParamList, 'OnboardAge'>;

export function OnboardAgeScreen({ navigation }: { navigation: Nav }) {
  const insets = useSafeAreaInsets();
  const { draft, setDraft } = useOnboardingDraft();

  return (
    <View style={[onboardingStyles.screen, { paddingTop: insets.top + 12 }]}>
      <OnboardingProgress step={1} />
      <Text style={onboardingStyles.title}>How old are you?</Text>
      <Text style={onboardingStyles.subtitle}>
        Helps us tailor nutrition guidance.
      </Text>
      <TextInput
        style={onboardingStyles.input}
        placeholder="Age"
        placeholderTextColor="#AEAEB2"
        value={draft.age}
        onChangeText={(t) => setDraft({ age: t.replace(/[^0-9]/g, '') })}
        keyboardType="number-pad"
        maxLength={3}
      />
      <Pressable
        style={onboardingStyles.primaryBtn}
        onPress={() => navigation.navigate('OnboardHeight')}
      >
        <Text style={onboardingStyles.primaryBtnText}>Continue</Text>
      </Pressable>
    </View>
  );
}
