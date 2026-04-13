import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Pressable, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useOnboardingDraft } from '../../context/OnboardingDraftContext';
import type { OnboardingStackParamList } from '../../navigation/types';
import { OnboardingProgress } from './OnboardingProgress';
import { onboardingStyles } from './onboardingStyles';

type Nav = NativeStackNavigationProp<OnboardingStackParamList, 'OnboardName'>;

export function OnboardNameScreen({ navigation }: { navigation: Nav }) {
  const insets = useSafeAreaInsets();
  const { draft, setDraft } = useOnboardingDraft();

  return (
    <View style={[onboardingStyles.screen, { paddingTop: insets.top + 12 }]}>
      <OnboardingProgress step={0} />
      <Text style={onboardingStyles.title}>{`What's your name?`}</Text>
      <Text style={onboardingStyles.subtitle}>
        {`We'll personalize your ChefCam experience.`}
      </Text>
      <TextInput
        style={onboardingStyles.input}
        placeholder="Your name"
        placeholderTextColor="#AEAEB2"
        value={draft.displayName}
        onChangeText={(t) => setDraft({ displayName: t })}
        autoCapitalize="words"
        autoCorrect={false}
      />
      <Pressable
        style={onboardingStyles.primaryBtn}
        onPress={() => {
          if (!draft.displayName.trim()) return;
          navigation.navigate('OnboardAge');
        }}
      >
        <Text style={onboardingStyles.primaryBtnText}>Continue</Text>
      </Pressable>
    </View>
  );
}
