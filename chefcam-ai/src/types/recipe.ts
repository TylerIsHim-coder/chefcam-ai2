export type Recipe = {
  id: string;
  title: string;
  source: string;
  url: string;
  time: string;
  kcal: number;
  image: string;
  /** Normalized ingredient tokens for mock matching */
  tags: string[];
  /** Display rating 4.2–5 from model or AI batch; cards fall back to a stable estimate if unset */
  rating?: number;
};
