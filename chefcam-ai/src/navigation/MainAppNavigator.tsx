import { NavigationContainer, DefaultTheme } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { CustomTabBar } from '../components/CustomTabBar';
import { colors } from '../theme/colors';
import { DashboardScreen } from '../screens/DashboardScreen';
import { ManualInputScreen } from '../screens/ManualInputScreen';
import { PlaceholderScreen } from '../screens/PlaceholderScreen';
import { ProfileScreen } from '../screens/ProfileScreen';
import { RecipesListScreen } from '../screens/RecipesListScreen';
import { RecipeDetailScreen } from '../screens/RecipeDetailScreen';
import { FridgeRecipeResultsScreen } from '../screens/FridgeRecipeResultsScreen';
import { RecipeFindingScreen } from '../screens/RecipeFindingScreen';
import { ScanScreen } from '../screens/ScanScreen';
import type { MainStackParamList, MainTabParamList } from './types';

const Stack = createNativeStackNavigator<MainStackParamList>();
const Tab = createBottomTabNavigator<MainTabParamList>();

const navTheme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    background: colors.background,
  },
};

function MainTabs() {
  return (
    <Tab.Navigator
      tabBar={(props) => <CustomTabBar {...props} />}
      screenOptions={{ headerShown: false }}
    >
      <Tab.Screen
        name="Home"
        component={DashboardScreen}
        options={{ tabBarLabel: 'Home' }}
      />
      <Tab.Screen
        name="Progress"
        component={ProgressTab}
        options={{ tabBarLabel: 'Progress' }}
      />
      <Tab.Screen
        name="Recipes"
        component={RecipesListScreen}
        options={{ tabBarLabel: 'Recipes' }}
      />
      <Tab.Screen
        name="Profile"
        component={ProfileScreen}
        options={{ tabBarLabel: 'Profile' }}
      />
    </Tab.Navigator>
  );
}

function ProgressTab() {
  return (
    <PlaceholderScreen
      title="Progress"
      subtitle="Track cooking streaks, macros, and scan history — wire this tab to your analytics backend when you are ready."
    />
  );
}

export function MainAppNavigator() {
  return (
    <NavigationContainer theme={navTheme}>
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        <Stack.Screen name="Main" component={MainTabs} />
        <Stack.Screen
          name="Scan"
          component={ScanScreen}
          options={{
            animation: 'fade',
            presentation: 'fullScreenModal',
          }}
        />
        <Stack.Screen
          name="RecipeFinding"
          component={RecipeFindingScreen}
          options={{
            animation: 'slide_from_right',
            gestureEnabled: false,
          }}
        />
        <Stack.Screen
          name="FridgeRecipeResults"
          component={FridgeRecipeResultsScreen}
          options={{
            animation: 'slide_from_right',
          }}
        />
        <Stack.Screen
          name="ManualInput"
          component={ManualInputScreen}
          options={{
            presentation: 'modal',
            animation: 'slide_from_bottom',
          }}
        />
        <Stack.Screen
          name="RecipeDetail"
          component={RecipeDetailScreen}
          options={{
            animation: 'slide_from_right',
          }}
        />
      </Stack.Navigator>
    </NavigationContainer>
  );
}
