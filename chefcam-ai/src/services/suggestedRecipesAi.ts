import type { Recipe } from '../types/recipe';
import { clampDisplayRating, syntheticPopularityRating } from '../utils/recipeDisplayRating';
import {
  chefcamBackendConfigured,
  chefcamOpenAiPost,
  openAiClientKey,
  openAiRouteAvailable,
} from './chefcamApi';

const MODEL = 'gpt-4o-mini' as const;
const CHAT_URL = 'https://api.openai.com/v1/chat/completions' as const;

const FALLBACK_IMAGES = [
  'https://images.unsplash.com/photo-1467003909585-2f8a72700288?w=800&q=80',
  'https://images.unsplash.com/photo-1546793665-c74683f339c1?w=800&q=80',
  'https://images.unsplash.com/photo-1612874742237-6526221588e3?w=800&q=80',
  'https://images.unsplash.com/photo-1499636136210-6f4ee915583e?w=800&q=80',
  'https://images.unsplash.com/photo-1588168333986-5078d3ae3976?w=800&q=80',
  'https://images.unsplash.com/photo-1476124369491-e7addf5db371?w=800&q=80',
];

function slugId(title: string, index: number): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);
  return `suggested-${base || 'recipe'}-${index}`;
}

function coerceRecipe(row: unknown, index: number): Recipe | null {
  if (!row || typeof row !== 'object') return null;
  const o = row as Record<string, unknown>;
  const title = typeof o.title === 'string' ? o.title.trim() : '';
  if (!title) return null;
  const source =
    typeof o.source === 'string' && o.source.trim()
      ? o.source.trim()
      : 'Recipe';
  const url =
    typeof o.url === 'string' && /^https:\/\//i.test(o.url.trim())
      ? o.url.trim()
      : 'https://www.allrecipes.com/';
  const time =
    typeof o.time === 'string' && o.time.trim() ? o.time.trim() : '30m';
  let kcal = 400;
  if (typeof o.kcal === 'number' && Number.isFinite(o.kcal)) {
    kcal = Math.max(80, Math.min(1200, Math.round(o.kcal)));
  }
  const rawImg = typeof o.image === 'string' ? o.image.trim() : '';
  const image = /^https:\/\//i.test(rawImg)
    ? rawImg
    : FALLBACK_IMAGES[index % FALLBACK_IMAGES.length]!;
  const tags: string[] = [];
  if (Array.isArray(o.tags)) {
    for (const t of o.tags) {
      if (typeof t === 'string' && t.trim()) tags.push(t.trim().toLowerCase());
    }
  }
  let rating: number | undefined;
  if (typeof o.rating === 'number' && Number.isFinite(o.rating)) {
    rating = clampDisplayRating(o.rating);
  } else if (typeof o.rating === 'string') {
    const p = parseFloat(o.rating.replace(/,/g, '.'));
    if (Number.isFinite(p)) rating = clampDisplayRating(p);
  }
  if (rating == null) {
    rating = syntheticPopularityRating(url, title);
  }
  return {
    id: slugId(title, index),
    title,
    source,
    url,
    time,
    kcal,
    image,
    tags,
    rating,
  };
}

/**
 * Generate six recipe cards tailored to the user's most common fridge ingredients.
 */
export async function fetchSuggestedRecipesFromCommonIngredients(
  topIngredients: readonly string[]
): Promise<Recipe[]> {
  if (!openAiRouteAvailable() || topIngredients.length === 0) return [];

  const list = topIngredients.join(', ');
  const system = [
    'You suggest home cooking. Reply with JSON only: an object {"recipes":[...]} where recipes has exactly 6 items.',
    'Each item: title (string), source (short publisher label like "NYT COOKING" or "SERIOUS EATS"), url (https link to a real recipe article on one of: allrecipes.com, bonappetit.com, seriouseats.com, epicurious.com, bbcgoodfood.com, minimalistbaker.com, halfbakedharvest.com, nytimes.com, natashaskitchen.com, simplyrecipes.com, foodnetwork.com, tasty.co, delish.com, thepioneerwoman.com, skinnytaste.com, budgetbytes.com, cookieandkate.com, loveandlemons.com, gimmesomeoven.com), time (string like "25m"), kcal (integer estimate 200-750), image (https URL, prefer images.unsplash.com food photos that fit the dish), tags (string[] of ingredient keywords), rating (number with one decimal between 4.2 and 4.9 — how famous and well-liked that recipe likely is).',
    'Recipes must be distinct (meal types/cuisines) and clearly use several of the user ingredients the user commonly stocks.',
    'Never invent domains outside the list; URLs must be plausible recipe pages.',
  ].join(' ');

  const user = `These ingredients show up most often in this user's fridge scans: ${list}.\nReturn 6 personalized recipe suggestions.`;

  const chatBody = {
    model: MODEL,
    temperature: 0.55,
    response_format: { type: 'json_object' },
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: user },
    ],
  };

  const res = chefcamBackendConfigured()
    ? await chefcamOpenAiPost('/v1/chat/completions', chatBody)
    : await fetch(CHAT_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${openAiClientKey()!}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(chatBody),
      });

  const text = await res.text();
  if (!res.ok) {
    console.warn('[ChefCam][suggestedRecipesAi]', res.status, text.slice(0, 200));
    return [];
  }

  let data: unknown;
  try {
    data = JSON.parse(text) as { choices?: { message?: { content?: string } }[] };
  } catch {
    return [];
  }

  const content = data as {
    choices?: { message?: { content?: string } }[];
  };
  const rawJson = content.choices?.[0]?.message?.content;
  if (typeof rawJson !== 'string') return [];

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson) as unknown;
  } catch {
    return [];
  }

  const root = parsed as { recipes?: unknown };
  if (!Array.isArray(root.recipes)) return [];

  const out: Recipe[] = [];
  for (let i = 0; i < root.recipes.length && out.length < 6; i++) {
    const r = coerceRecipe(root.recipes[i], i);
    if (r) out.push(r);
  }
  return out;
}
