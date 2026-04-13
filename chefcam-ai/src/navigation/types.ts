import type { NavigatorScreenParams } from '@react-navigation/native';
import type { FridgeIngredient } from '../types/fridgeIngredient';

export type MainTabParamList = {
  Home: undefined;
  Progress: undefined;
  Recipes: undefined;
  Profile: undefined;
};

export type RecipeDetailParams = {
  url: string;
  initialTitle?: string;
  initialSource?: string;
  initialImage?: string;
  initialKcal?: number;
  /** Card rating 4.2–4.9 when URL metadata has none */
  initialRating?: number;
};

export type MainStackParamList = {
  Main: NavigatorScreenParams<MainTabParamList> | undefined;
  Scan: undefined;
  ManualInput: undefined;
  /** Fridge flow: web recipe generation after user confirms ingredients */
  RecipeFinding: { ingredients: FridgeIngredient[] };
  FridgeRecipeResults: undefined;
  RecipeDetail: RecipeDetailParams;
};

export type OnboardingStackParamList = {
  Welcome: undefined;
  OnboardName: undefined;
  OnboardAge: undefined;
  OnboardHeight: undefined;
  OnboardWeight: undefined;
  OnboardActivity: undefined;
  OnboardCalorieGoal: undefined;
  Auth: { mode?: 'signin' | 'signup'; fromOnboarding?: boolean };
};

/** @deprecated Use MainStackParamList for the main app stack */
export type RootStackParamList = MainStackParamList;

declare global {
  namespace ReactNavigation {
    interface RootParamList extends MainStackParamList {}
  }
}
