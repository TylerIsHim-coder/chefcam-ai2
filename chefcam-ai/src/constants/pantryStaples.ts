/**
 * Pantry items the user selects on Profile. `matchTag` aligns with recipe `tags` matching.
 */
export type PantryStapleDef = {
  id: string;
  label: string;
  /** Lowercase token merged into ingredient matching */
  matchTag: string;
};

export const PANTRY_STAPLES: PantryStapleDef[] = [
  { id: 'salt', label: 'Salt', matchTag: 'salt' },
  { id: 'pepper', label: 'Black pepper', matchTag: 'pepper' },
  { id: 'olive-oil', label: 'Olive oil', matchTag: 'olive' },
  { id: 'veg-oil', label: 'Vegetable oil', matchTag: 'oil' },
  { id: 'butter', label: 'Butter', matchTag: 'butter' },
  { id: 'flour', label: 'All-purpose flour', matchTag: 'flour' },
  { id: 'sugar', label: 'Sugar', matchTag: 'sugar' },
  { id: 'brown-sugar', label: 'Brown sugar', matchTag: 'sugar' },
  { id: 'baking-powder', label: 'Baking powder', matchTag: 'baking' },
  { id: 'vanilla', label: 'Vanilla extract', matchTag: 'vanilla' },
  { id: 'garlic-powder', label: 'Garlic powder', matchTag: 'garlic' },
  { id: 'onion-powder', label: 'Onion powder', matchTag: 'onion' },
  { id: 'oregano', label: 'Oregano (dried)', matchTag: 'oregano' },
  { id: 'basil', label: 'Basil (dried)', matchTag: 'basil' },
  { id: 'thyme', label: 'Thyme', matchTag: 'thyme' },
  { id: 'paprika', label: 'Paprika', matchTag: 'paprika' },
  { id: 'cumin', label: 'Cumin', matchTag: 'cumin' },
  { id: 'cinnamon', label: 'Cinnamon', matchTag: 'cinnamon' },
  { id: 'chili', label: 'Chili powder / flakes', matchTag: 'chili' },
  { id: 'soy-sauce', label: 'Soy sauce', matchTag: 'soy' },
  { id: 'vinegar', label: 'Vinegar', matchTag: 'vinegar' },
  { id: 'rice', label: 'Rice', matchTag: 'rice' },
  { id: 'pasta', label: 'Dried pasta', matchTag: 'pasta' },
  { id: 'stock-cube', label: 'Stock / bouillon', matchTag: 'stock' },
  { id: 'mustard', label: 'Mustard', matchTag: 'mustard' },
  { id: 'mayo', label: 'Mayonnaise', matchTag: 'mayo' },
  { id: 'ketchup', label: 'Ketchup', matchTag: 'ketchup' },
  { id: 'hot-sauce', label: 'Hot sauce', matchTag: 'hot' },
  { id: 'parmesan', label: 'Parmesan (block or grated)', matchTag: 'parmesan' },
  { id: 'milk', label: 'Milk', matchTag: 'milk' },
  { id: 'eggs', label: 'Eggs', matchTag: 'egg' },
  { id: 'lemon', label: 'Lemon / lemon juice', matchTag: 'lemon' },
  { id: 'lime', label: 'Lime', matchTag: 'lime' },
  { id: 'honey', label: 'Honey', matchTag: 'honey' },
  { id: 'nuts', label: 'Mixed nuts', matchTag: 'nuts' },
  { id: 'oats', label: 'Rolled oats', matchTag: 'oats' },
];
