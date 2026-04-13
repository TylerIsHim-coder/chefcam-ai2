import type { Recipe } from '../types/recipe';

/**
 * Curated recipes from major publishers. Tap opens the recipe on the publisher site.
 * Swap in your API results later; keep the same `Recipe` shape.
 */
export const RECIPE_CATALOG: Recipe[] = [
  {
    id: 'nyt-salmon',
    title: 'Lemon Herb Seared Salmon with Asparagus',
    source: 'NYT COOKING',
    url: 'https://cooking.nytimes.com/recipes/1019274-salmon-with-tomatoes-and-olives',
    time: '25m',
    kcal: 420,
    image:
      'https://images.unsplash.com/photo-1467003909585-2f8a72700288?w=800&q=80',
    tags: ['salmon', 'tomato', 'lemon', 'garlic', 'olive', 'asparagus'],
  },
  {
    id: 'ba-caesar',
    title: 'Classic Caesar Salad',
    source: 'BON APPÉTIT',
    url: 'https://www.bonappetit.com/recipe/classic-caesar-salad',
    time: '20m',
    kcal: 280,
    image:
      'https://images.unsplash.com/photo-1546793665-c74683f339c1?w=800&q=80',
    tags: ['romaine', 'lemon', 'garlic', 'egg', 'parmesan', 'butter'],
  },
  {
    id: 'nyt-carbonara',
    title: 'Spaghetti Carbonara',
    source: 'NYT COOKING',
    url: 'https://cooking.nytimes.com/recipes/1016561-spaghetti-carbonara',
    time: '30m',
    kcal: 510,
    image:
      'https://images.unsplash.com/photo-1612874742237-6526221588e3?w=800&q=80',
    tags: ['pasta', 'egg', 'cheese', 'bacon', 'garlic', 'butter'],
  },
  {
    id: 'ba-cookies',
    title: 'Chocolate Chip Cookies',
    source: 'BON APPÉTIT',
    url: 'https://www.bonappetit.com/recipe/bas-best-chocolate-chip-cookies',
    time: '45m',
    kcal: 190,
    image:
      'https://images.unsplash.com/photo-1499636136210-6f4ee915583e?w=800&q=80',
    tags: ['butter', 'egg', 'flour', 'chocolate', 'vanilla', 'sugar'],
  },
  {
    id: 'ba-guac',
    title: 'The Best Guacamole',
    source: 'BON APPÉTIT',
    url: 'https://www.bonappetit.com/recipe/bas-best-guacamole',
    time: '15m',
    kcal: 120,
    image:
      'https://images.unsplash.com/photo-1588168333986-5078d3ae3976?w=800&q=80',
    tags: ['avocado', 'lime', 'tomato', 'onion', 'garlic', 'cilantro'],
  },
  {
    id: 'nyt-risotto',
    title: 'Mushroom Risotto',
    source: 'NYT COOKING',
    url: 'https://cooking.nytimes.com/recipes/1016204-mushroom-risotto',
    time: '50m',
    kcal: 440,
    image:
      'https://images.unsplash.com/photo-1476124369491-e7addf5db371?w=800&q=80',
    tags: ['mushroom', 'rice', 'butter', 'wine', 'parmesan', 'garlic'],
  },
];
