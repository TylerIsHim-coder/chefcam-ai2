/**
 * Meal vision: replace with a vision + LLM API that returns nutrition for the plate photo.
 * Values below are deterministic from the image URI until a real model is wired.
 */

export type MealNutritionEstimate = {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
};

function fingerprint(uri: string): number {
  let h = 2166136261;
  for (let i = 0; i < uri.length; i++) {
    h ^= uri.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

/**
 * Returns macros with 0.1 g precision and calories aligned to the macro math
 * (4 kcal/g protein & carbs, 9 kcal/g fat) so totals look consistent.
 */
export async function analyzeMealImage(imageUri: string): Promise<MealNutritionEstimate> {
  await new Promise((r) => setTimeout(r, 2600));
  const fp = fingerprint(imageUri);

  const protein = round1(16 + (fp % 38) * 0.35 + (fp % 11) * 0.08);
  const carbs = round1(28 + (fp % 55) * 0.42 + (fp % 9) * 0.11);
  const fat = round1(9 + (fp % 26) * 0.28 + (fp % 6) * 0.07);
  const calories = Math.round(4 * protein + 4 * carbs + 9 * fat);

  return { calories, protein, carbs, fat };
}
