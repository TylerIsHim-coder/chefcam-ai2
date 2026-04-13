import { View } from 'react-native';
import { onboardingStyles } from './onboardingStyles';

const TOTAL_STEPS = 6;

export function OnboardingProgress({ step }: { step: number }) {
  return (
    <View style={onboardingStyles.progressRow}>
      {Array.from({ length: TOTAL_STEPS }, (_, i) => (
        <View
          key={i}
          style={[
            onboardingStyles.progressDot,
            i === step && onboardingStyles.progressDotActive,
          ]}
        />
      ))}
    </View>
  );
}
