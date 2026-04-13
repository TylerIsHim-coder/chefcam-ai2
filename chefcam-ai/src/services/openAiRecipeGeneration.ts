import type { FridgeIngredient } from '../types/fridgeIngredient';
import type { WebRecipeLink } from '../types/webRecipe';
import { yieldToMain } from '../utils/yieldToMain';
import { clampDisplayRating } from '../utils/recipeDisplayRating';
import { fetchBestRecipeArticleFromDdg } from '../utils/recipeDdgSearchBest';
import {
  buildSanitizedRecipeSearchQuery,
  canonicalPublisherRoot,
  inferPublisherRootFromSource,
  isLikelyNonRecipeHubUrl,
  isLikelyPublisherSearchUrl,
  isLikelySearchEngineResultsUrl,
  publisherDisplayName,
  websiteFieldToCanonicalRoot,
} from '../utils/recipeSiteSearchUrl';
import {
  chefcamBackendConfigured,
  chefcamGetRecipeUrl,
  chefcamOpenAiPost,
  chefcamPostJson,
  chefcamResolveRecipeUrl,
  openAiClientKey,
  openAiRouteAvailable,
} from './chefcamApi';

const RECIPE_MODEL = 'gpt-4o' as const;
const MAX_TOKENS = 4000;
const CHAT_URL = 'https://api.openai.com/v1/chat/completions' as const;
const TIMEOUT_MS = 180_000;
const RECIPE_CANDIDATES = 25;
const TARGET_COUNT = 15;
/** Parallel HEAD resolves per batch when ChefCam backend is on (plan: 3–5). */
const RESOLVE_CONCURRENCY = 4;

export type FetchOpenAiRecipeLinksOptions = {
  signal?: AbortSignal;
  onProgress?: (links: WebRecipeLink[]) => void;
};

export type OpenAiRecipeLinksResult = {
  links: WebRecipeLink[];
  timedOut: boolean;
};

function ingredientPhrase(ingredients: FridgeIngredient[]): string {
  return ingredients
    .map((i) => i.name.trim())
    .filter(Boolean)
    .join(', ');
}

/** Same prompt as server `recipesHandler.js` (keep URL suffix identical). */
const RECIPE_PROMPT_URL_SUFFIX =
  'For each recipe, you MUST provide a real, verified URL that actually exists on the website. Only suggest recipes you are certain exist on these sites. The URL must be the direct link to that specific recipe page, for example https://natashaskitchen.com/lemon-garlic-butter-salmon/ or https://www.allrecipes.com/recipe/8652/garlic-chicken/. Do not make up URLs. If you are not 100% certain the URL exists, leave the url field empty and we will handle it. Return the results as a JSON array.';

function buildRecipeUserPrompt(ingredientPhraseText: string): string {
  return `You are a culinary expert. Given these scanned fridge ingredients (${ingredientPhraseText}), generate exactly ${RECIPE_CANDIDATES} diverse and delicious recipe suggestions. Rules: Only suggest recipes from these approved sites: Allrecipes, Food Network, Epicurious, Natasha's Kitchen, Tasty, Simply Recipes, Serious Eats, BBC Good Food, Bon Appétit, NYT Cooking, Half Baked Harvest, Minimalist Baker, Delish, The Pioneer Woman, Skinnytaste, Budget Bytes, Cookie and Kate, Love and Lemons, and Gimme Some Oven. Every recipe must use the scanned ingredients as primary components. Prioritize the main protein detected — for example, if salmon is scanned, at least 5 recipes must feature salmon as the star. Make every recipe distinctly different in cooking style. Never show two similar dishes. Generate creative and flavorful combinations using the full ingredient list not just plain preparations. Return exactly ${RECIPE_CANDIDATES} recipes as a valid JSON array with these fields per recipe: name, website, description, rating, url, calories, protein, carbs, fat, cookTime. For every recipe you must set name to a specific, realistic recipe title and website to the exact allowlisted publisher hostname (e.g. natashaskitchen.com, foodnetwork.com) that matches where that dish would appear. ${RECIPE_PROMPT_URL_SUFFIX}`;
}

async function postRecipeChatCompletions(
  body: Record<string, unknown>,
  signal: AbortSignal
): Promise<Response> {
  if (chefcamBackendConfigured()) {
    return chefcamOpenAiPost('/v1/chat/completions', body, { signal });
  }
  const key = openAiClientKey();
  if (!key) {
    throw new Error(
      'Configure EXPO_PUBLIC_OPENAI_API_KEY or EXPO_PUBLIC_CHEFCAM_API_URL for recipe generation.'
    );
  }
  await yieldToMain();
  return fetch(CHAT_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
    signal,
  });
}

function extractJsonArraySlice(raw: string): string {
  const trimmed = raw.trim();
  const fence = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence?.[1]) return fence[1].trim();
  const start = trimmed.indexOf('[');
  const end = trimmed.lastIndexOf(']');
  if (start >= 0 && end > start) return trimmed.slice(start, end + 1);
  return trimmed;
}

function parseNum(raw: unknown): number | undefined {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw === 'string') {
    const n = parseFloat(raw.replace(/,/g, ''));
    if (Number.isFinite(n)) return n;
  }
  return undefined;
}

function parseCookMinutes(raw: unknown): number | undefined {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 0) return Math.round(raw);
  if (typeof raw === 'string') {
    const m = raw.match(/(\d+)\s*(?:min|minutes?|hrs?|hours?)?/i);
    if (m) return Math.max(0, parseInt(m[1]!, 10));
    const n = parseInt(raw.replace(/\D/g, ''), 10);
    if (Number.isFinite(n) && n > 0) return Math.min(n, 999);
  }
  return undefined;
}

function isPlausibleRecipeUrl(url: string): boolean {
  const t = url.trim();
  if (!/^https:\/\//i.test(t)) return false;
  try {
    const u = new URL(t);
    if (u.pathname === '/' || u.pathname.length < 4) return false;
    return true;
  } catch {
    return false;
  }
}

type OpenAiRecipeDraft = {
  link: WebRecipeLink;
  modelUrl: string;
  websiteRaw: string;
};

/** Publisher root: model URL host, then website field, then infer from source label. */
function inferPublisherRootForDraft(
  modelUrl: string,
  websiteRaw: string,
  sourceLabel: string
): string | null {
  if (modelUrl) {
    try {
      const c = canonicalPublisherRoot(new URL(modelUrl).hostname);
      if (c) return c;
    } catch {
      /* ignore */
    }
  }
  if (websiteRaw) {
    const w = websiteFieldToCanonicalRoot(websiteRaw);
    if (w) return w;
  }
  return inferPublisherRootFromSource(sourceLabel);
}

function parseRecipeDrafts(parsed: unknown): OpenAiRecipeDraft[] {
  if (!Array.isArray(parsed)) return [];
  const out: OpenAiRecipeDraft[] = [];
  for (const row of parsed) {
    if (out.length >= RECIPE_CANDIDATES) break;
    if (!row || typeof row !== 'object') continue;
    const o = row as Record<string, unknown>;
    const name =
      (typeof o.name === 'string' ? o.name.trim() : '') ||
      (typeof o.title === 'string' ? o.title.trim() : '');
    const modelUrl = typeof o.url === 'string' ? o.url.trim() : '';
    const websiteRaw = typeof o.website === 'string' ? o.website.trim() : '';
    const sourceLabel = websiteRaw || 'Recipe';
    const description = typeof o.description === 'string' ? o.description.trim() : undefined;
    const ratingRaw = parseNum(o.rating);
    const rating =
      ratingRaw != null ? clampDisplayRating(ratingRaw) : clampDisplayRating(4.5);
    const calories = parseNum(o.calories);
    const protein = parseNum(o.protein);
    const carbs = parseNum(o.carbs);
    const fat = parseNum(o.fat);
    const readyFromCook = parseCookMinutes(o.cookTime);

    if (!name) continue;
    if (!inferPublisherRootForDraft(modelUrl, websiteRaw, sourceLabel)) continue;

    const initialUrl =
      modelUrl &&
      /^https:\/\//i.test(modelUrl) &&
      !isLikelySearchEngineResultsUrl(modelUrl) &&
      !isLikelyPublisherSearchUrl(modelUrl)
        ? modelUrl.trim()
        : '';

    out.push({
      modelUrl,
      websiteRaw,
      link: {
        title: name,
        url: initialUrl,
        source: sourceLabel,
        description,
        rating,
        calories,
        protein,
        carbs,
        fat,
        readyInMinutes: readyFromCook,
      },
    });
  }
  return out;
}

async function resolveOpenAiRecipeDraft(
  draft: OpenAiRecipeDraft,
  signal: AbortSignal
): Promise<WebRecipeLink | null> {
  const { link, modelUrl, websiteRaw } = draft;
  const sourceLabel = websiteRaw || 'Recipe';
  const root = inferPublisherRootForDraft(modelUrl, websiteRaw, sourceLabel);
  if (!root) return null;

  const titleQuery = buildSanitizedRecipeSearchQuery(link.title, '', []);

  const backendOn = chefcamBackendConfigured();
  const modelHttps =
    modelUrl &&
    /^https:\/\//i.test(modelUrl) &&
    !isLikelySearchEngineResultsUrl(modelUrl) &&
    !isLikelyPublisherSearchUrl(modelUrl)
      ? modelUrl.trim()
      : '';

  let outUrl = '';

  if (backendOn && modelHttps && isPlausibleRecipeUrl(modelHttps)) {
    let probe: { ok: boolean; finalUrl?: string };
    try {
      probe = await chefcamResolveRecipeUrl(modelHttps, { signal });
    } catch {
      probe = { ok: false };
    }
    if (
      probe.ok &&
      probe.finalUrl &&
      !isLikelySearchEngineResultsUrl(probe.finalUrl) &&
      !isLikelyPublisherSearchUrl(probe.finalUrl) &&
      !isLikelyNonRecipeHubUrl(probe.finalUrl)
    ) {
      outUrl = probe.finalUrl;
    }
  }

  if (
    !outUrl &&
    link.url &&
    isPlausibleRecipeUrl(link.url) &&
    !isLikelySearchEngineResultsUrl(link.url) &&
    !isLikelyPublisherSearchUrl(link.url) &&
    !isLikelyNonRecipeHubUrl(link.url)
  ) {
    outUrl = link.url;
  }

  if (!outUrl && backendOn) {
    try {
      const scraped = await chefcamGetRecipeUrl(link.title, websiteRaw || sourceLabel, {
        signal,
      });
      if (scraped.url) {
        if (!scraped.fallback) {
          try {
            const verified = await chefcamResolveRecipeUrl(scraped.url, { signal });
            if (
              verified.ok &&
              verified.finalUrl &&
              !isLikelySearchEngineResultsUrl(verified.finalUrl) &&
              !isLikelyPublisherSearchUrl(verified.finalUrl) &&
              !isLikelyNonRecipeHubUrl(verified.finalUrl)
            ) {
              outUrl = verified.finalUrl;
            }
          } catch {
            /* use scraped URL when plausible */
          }
          if (
            !outUrl &&
            isPlausibleRecipeUrl(scraped.url) &&
            !isLikelySearchEngineResultsUrl(scraped.url) &&
            !isLikelyPublisherSearchUrl(scraped.url) &&
            !isLikelyNonRecipeHubUrl(scraped.url)
          ) {
            outUrl = scraped.url;
          }
        } else if (
          isPlausibleRecipeUrl(scraped.url) &&
          !isLikelySearchEngineResultsUrl(scraped.url) &&
          !isLikelyPublisherSearchUrl(scraped.url) &&
          !isLikelyNonRecipeHubUrl(scraped.url)
        ) {
          outUrl = scraped.url;
        }
      }
    } catch {
      /* continue */
    }
  }

  if (
    !outUrl ||
    isLikelySearchEngineResultsUrl(outUrl) ||
    isLikelyPublisherSearchUrl(outUrl)
  ) {
    const ddgArticle = await fetchBestRecipeArticleFromDdg(root, titleQuery, signal);
    if (ddgArticle) {
      if (backendOn) {
        try {
          const verified = await chefcamResolveRecipeUrl(ddgArticle, { signal });
          if (
            verified.ok &&
            verified.finalUrl &&
            !isLikelySearchEngineResultsUrl(verified.finalUrl) &&
            !isLikelyPublisherSearchUrl(verified.finalUrl) &&
            !isLikelyNonRecipeHubUrl(verified.finalUrl)
          ) {
            outUrl = verified.finalUrl;
          } else if (
            !isLikelySearchEngineResultsUrl(ddgArticle) &&
            !isLikelyPublisherSearchUrl(ddgArticle) &&
            !isLikelyNonRecipeHubUrl(ddgArticle)
          ) {
            outUrl = ddgArticle;
          }
        } catch {
          if (
            !isLikelySearchEngineResultsUrl(ddgArticle) &&
            !isLikelyPublisherSearchUrl(ddgArticle) &&
            !isLikelyNonRecipeHubUrl(ddgArticle)
          ) {
            outUrl = ddgArticle;
          }
        }
      } else if (
        !isLikelySearchEngineResultsUrl(ddgArticle) &&
        !isLikelyPublisherSearchUrl(ddgArticle) &&
        !isLikelyNonRecipeHubUrl(ddgArticle)
      ) {
        outUrl = ddgArticle;
      }
    }
  }

  const bad =
    !outUrl ||
    isLikelySearchEngineResultsUrl(outUrl) ||
    isLikelyPublisherSearchUrl(outUrl) ||
    isLikelyNonRecipeHubUrl(outUrl);

  if (bad) return null;

  return {
    ...link,
    url: outUrl,
    source: publisherDisplayName(root, sourceLabel),
  };
}

async function resolveOpenAiRecipeDrafts(
  drafts: readonly OpenAiRecipeDraft[],
  signal: AbortSignal
): Promise<WebRecipeLink[]> {
  const resolved: WebRecipeLink[] = [];
  for (let i = 0; i < drafts.length; i += RESOLVE_CONCURRENCY) {
    const slice = drafts.slice(i, i + RESOLVE_CONCURRENCY);
    const part = await Promise.all(
      slice.map((d) => resolveOpenAiRecipeDraft(d, signal))
    );
    for (const row of part) {
      if (row) resolved.push(row);
    }
    await yieldToMain();
  }
  return resolved;
}

/**
 * Calls ChefCam POST /api/recipes (gpt-4o + product prompt on the server); 180s timeout.
 */
export async function fetchOpenAiRecipeLinks(
  ingredients: FridgeIngredient[],
  options?: FetchOpenAiRecipeLinksOptions
): Promise<OpenAiRecipeLinksResult> {
  if (!openAiRouteAvailable()) {
    return { links: [], timedOut: false };
  }

  if (ingredients.length === 0) {
    return { links: [], timedOut: false };
  }

  const parent = options?.signal;
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  const onParentAbort = () => ctrl.abort();
  if (parent) {
    if (parent.aborted) ctrl.abort();
    else parent.addEventListener('abort', onParentAbort, { once: true });
  }

  let timedOut = false;
  try {
    const phrase = ingredientPhrase(ingredients);
    let rawContent: string;

    if (chefcamBackendConfigured()) {
      const res = await chefcamPostJson(
        '/api/recipes',
        { ingredients },
        { signal: ctrl.signal }
      );
      const text = await res.text();
      if (!res.ok) {
        throw new Error(
          `Recipe API request failed (${res.status}): ${text.slice(0, 240)}`.trim()
        );
      }
      let data: { content?: string };
      try {
        data = JSON.parse(text) as typeof data;
      } catch {
        throw new Error('ChefCam API returned non-JSON.');
      }
      rawContent = typeof data.content === 'string' ? data.content : '';
      if (!rawContent.trim()) {
        throw new Error('ChefCam API returned an empty recipe message.');
      }
    } else {
      const body = {
        model: RECIPE_MODEL,
        messages: [
          {
            role: 'user' as const,
            content: buildRecipeUserPrompt(phrase),
          },
        ],
        max_tokens: MAX_TOKENS,
        temperature: 0.65,
      };
      const res = await postRecipeChatCompletions(body, ctrl.signal);
      const text = await res.text();
      if (!res.ok) {
        throw new Error(
          `OpenAI recipe request failed (${res.status}): ${text.slice(0, 240)}`.trim()
        );
      }
      let data: {
        choices?: { message?: { content?: string } }[];
      };
      try {
        data = JSON.parse(text) as typeof data;
      } catch {
        throw new Error('OpenAI returned non-JSON.');
      }
      rawContent = data.choices?.[0]?.message?.content ?? '';
      if (!rawContent.trim()) {
        throw new Error('OpenAI returned an empty recipe message.');
      }
    }

    await yieldToMain();
    let parsed: unknown;
    try {
      parsed = JSON.parse(extractJsonArraySlice(rawContent)) as unknown;
    } catch {
      throw new Error('Could not parse recipe JSON from the model.');
    }

    const drafts = parseRecipeDrafts(parsed);
    const links = await resolveOpenAiRecipeDrafts(drafts, ctrl.signal);
    const trimmed = links.slice(0, TARGET_COUNT);
    options?.onProgress?.(trimmed);
    return { links: trimmed, timedOut };
  } catch (e) {
    if (ctrl.signal.aborted || (e instanceof Error && e.name === 'AbortError')) {
      timedOut = true;
      return { links: [], timedOut: true };
    }
    throw e;
  } finally {
    clearTimeout(t);
    if (parent) parent.removeEventListener('abort', onParentAbort);
  }
}
