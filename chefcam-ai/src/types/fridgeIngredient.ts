/** One fridge item from vision, voice follow-up, or manual entry. */
export type FridgeIngredient = {
  /** Single food emoji for UI badge */
  emoji: string;
  /** Lowercase English; used for dedupe and recipe tag matching */
  name: string;
};
