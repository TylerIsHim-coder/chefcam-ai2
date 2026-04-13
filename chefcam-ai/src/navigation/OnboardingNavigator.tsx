import { NavigationContainer, DefaultTheme } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useAuth } from '../context/AuthContext';
import { AuthScreen } from '../screens/onboarding/AuthScreen';
import { OnboardActivityScreen } from '../screens/onboarding/OnboardActivityScreen';
import { OnboardAgeScreen } from '../screens/onboarding/OnboardAgeScreen';
import { OnboardCalorieGoalScreen } from '../screens/onboarding/OnboardCalorieGoalScreen';
import { OnboardHeightScreen } from '../screens/onboarding/OnboardHeightScreen';
import { OnboardNameScreen } from '../screens/onboarding/OnboardNameScreen';
import { OnboardWeightScreen } from '../screens/onboarding/OnboardWeightScreen';
import { WelcomeScreen } from '../screens/onboarding/WelcomeScreen';
import { colors } from '../theme/colors';
import type { OnboardingStackParamList } from './types';

const Stack = createNativeStackNavigator<OnboardingStackParamList>();

const navTheme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    background: '#FFFFFF',
  },
};

export function OnboardingNavigator() {
  const { session, profile } = useAuth();

  const initialRouteName: keyof OnboardingStackParamList =
    session && profile && !profile.onboarding_completed
      ? 'OnboardName'
      : 'Welcome';

  return (
    <NavigationContainer theme={navTheme}>
      <Stack.Navigator
        key={session?.user?.id ?? 'guest'}
        initialRouteName={initialRouteName}
        screenOptions={{
          headerShown: false,
          animation: 'slide_from_right',
          contentStyle: { backgroundColor: '#FFFFFF' },
        }}
      >
        <Stack.Screen name="Welcome" component={WelcomeScreen} />
        <Stack.Screen name="OnboardName" component={OnboardNameScreen} />
        <Stack.Screen name="OnboardAge" component={OnboardAgeScreen} />
        <Stack.Screen name="OnboardHeight" component={OnboardHeightScreen} />
        <Stack.Screen name="OnboardWeight" component={OnboardWeightScreen} />
        <Stack.Screen name="OnboardActivity" component={OnboardActivityScreen} />
        <Stack.Screen
          name="OnboardCalorieGoal"
          component={OnboardCalorieGoalScreen}
        />
        <Stack.Screen name="Auth" component={AuthScreen} />
      </Stack.Navigator>
    </NavigationContainer>
  );
}
