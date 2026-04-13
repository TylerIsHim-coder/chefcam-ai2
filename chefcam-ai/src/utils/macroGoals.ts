/** Derive daily macro targets from calorie goal (~28% protein, 45% carbs, 27% fat). */
export function macroGoalsFromCalorieGoal(calorieGoal: number): {
  protein: number;
  carbs: number;
  fat: number;
} {
  const g = Math.max(100, calorieGoal);
  return {
    protein: Math.max(25, Math.round((g * 0.28) / 4)),
    carbs: Math.max(40, Math.round((g * 0.45) / 4)),
    fat: Math.max(15, Math.round((g * 0.27) / 9)),
  };
}
