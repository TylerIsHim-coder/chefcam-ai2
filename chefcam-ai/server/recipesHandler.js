/**
 * POST /api/recipes — gpt-4o with the same recipe prompt as the Expo app.
 */

const {
  resolveRecipeArticleUrlCore,
  shouldReplaceRecipeUrl,
  isAcceptableResolvedArticleUrl,
} = require('./recipeArticleResolve');
const { websiteLabelToRoot, canonicalPublisherRoot } = require('./recipeSiteUrl');

const RECIPE_MODEL = 'gpt-4o';
const MAX_TOKENS = 4000;
const TIMEOUT_MS = 180_000;
// Generate more ideas than we need so URL resolution can filter safely.
const RECIPE_IDEA_CANDIDATES = 45;
const TARGET_COUNT = 15;

const URL_SUFFIX_INSTRUCTIONS =
  'Do NOT include any URLs. We will look up and verify the real recipe-article URL ourselves. If you are not sure a recipe exists on the stated site, do not include it. Return the results as a JSON array.';

function ingredientPhraseFromBody(body) {
  const names = [];
  if (Array.isArray(body?.ingredients)) {
    for (const x of body.ingredients) {
      if (typeof x === 'string' && x.trim()) names.push(x.trim());
      else if (x && typeof x === 'object' && typeof x.name === 'string' && x.name.trim()) {
        names.push(x.name.trim());
      }
    }
  } else if (Array.isArray(body?.ingredientNames)) {
    for (const s of body.ingredientNames) {
      if (typeof s === 'string' && s.trim()) names.push(s.trim());
    }
  }
  return names
    .map((s) => s.toLowerCase())
    .filter(Boolean)
    .join(', ');
}

/** Keep in sync with src/services/openAiRecipeGeneration.ts → buildRecipeUserPrompt */
function buildRecipeUserPrompt(ingredientPhraseText) {
  return `You are a culinary expert. Given these scanned fridge ingredients (${ingredientPhraseText}), generate exactly ${RECIPE_IDEA_CANDIDATES} diverse and delicious recipe suggestions. Rules: Only suggest recipes from these approved sites: Allrecipes, Food Network, Epicurious, Natasha's Kitchen, Tasty, Simply Recipes, Serious Eats, BBC Good Food, Bon Appétit, NYT Cooking, Half Baked Harvest, Minimalist Baker, Delish, The Pioneer Woman, Skinnytaste, Budget Bytes, Cookie and Kate, Love and Lemons, and Gimme Some Oven. Every recipe must use the scanned ingredients as primary components. Prioritize the main protein detected — for example, if salmon is scanned, at least 8 recipes must feature salmon as the star. Make every recipe distinctly different in cooking style. Never show two similar dishes. Generate creative and flavorful combinations using the full ingredient list not just plain preparations. Return exactly ${RECIPE_IDEA_CANDIDATES} recipes as a valid JSON array with these fields per recipe: name, website, description, rating, calories, protein, carbs, fat, cookTime. For every recipe you must set name to a specific, realistic recipe title and website to the exact allowlisted publisher hostname (e.g. natashaskitchen.com, foodnetwork.com) that matches where that dish would appear. ${URL_SUFFIX_INSTRUCTIONS}`;
}

function extractJsonArraySlice(raw) {
  const trimmed = raw.trim();
  const fence = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence?.[1]) return fence[1].trim();
  const start = trimmed.indexOf('[');
  const end = trimmed.lastIndexOf(']');
  if (start >= 0 && end > start) return trimmed.slice(start, end + 1);
  return trimmed;
}

const RECIPE_JSON_SCHEMA = {
  name: 'recipe_links',
  strict: true,
  schema: {
    // OpenAI requires the top-level schema to be an object.
    type: 'object',
    additionalProperties: false,
    required: ['recipes'],
    properties: {
      recipes: {
        type: 'array',
        minItems: RECIPE_IDEA_CANDIDATES,
        maxItems: RECIPE_IDEA_CANDIDATES,
        items: {
          type: 'object',
          additionalProperties: false,
          required: [
            'name',
            'website',
            'description',
            'rating',
            'calories',
            'protein',
            'carbs',
            'fat',
            'cookTime',
          ],
          properties: {
            name: { type: 'string' },
            website: { type: 'string' },
            description: { type: 'string' },
            rating: { type: 'number' },
            calories: { type: ['number', 'string'] },
            protein: { type: ['number', 'string'] },
            carbs: { type: ['number', 'string'] },
            fat: { type: ['number', 'string'] },
            cookTime: { type: ['number', 'string'] },
          },
        },
      },
    },
  },
};

const RECIPE_PUBLISHER_ROOTS = [
  'allrecipes.com',
  'foodnetwork.com',
  'epicurious.com',
  'natashaskitchen.com',
  'tasty.co',
  'simplyrecipes.com',
  'seriouseats.com',
  'bbcgoodfood.com',
  'bonappetit.com',
  'nytimes.com',
  'halfbakedharvest.com',
  'minimalistbaker.com',
  'delish.com',
  'thepioneerwoman.com',
  'skinnytaste.com',
  'budgetbytes.com',
  'cookieandkate.com',
  'loveandlemons.com',
  'gimmesomeoven.com',
];

function isAllowedRecipeHost(hostname) {
  const host = String(hostname || '')
    .replace(/^www\./, '')
    .toLowerCase();
  return RECIPE_PUBLISHER_ROOTS.some((root) => host === root || host.endsWith('.' + root));
}

async function probeRecipeUrl(urlStr, signal) {
  let r = await fetch(urlStr, {
    method: 'HEAD',
    redirect: 'follow',
    signal,
    headers: { 'User-Agent': 'ChefCam-LinkCheck/1.0' },
  });
  if (r.status === 405 || r.status === 501) {
    r = await fetch(urlStr, {
      method: 'GET',
      redirect: 'follow',
      signal,
      headers: {
        'User-Agent': 'ChefCam-LinkCheck/1.0',
        Range: 'bytes=0-0',
      },
    });
  }
  const ok = r.status >= 200 && r.status < 400;
  return { ok, status: r.status, finalUrl: r.url || urlStr };
}

function looksLikeRealRecipeTitle(title) {
  const t = String(title || '').trim();
  if (!t) return false;
  if (t.length < 8 || t.length > 90) return false;
  if (/,/.test(t) && t.split(',').length >= 3) return false; // keyword lists
  if (/\b(keyword|keywords|ingredients?:)\b/i.test(t)) return false;
  if (/\b(and|with)\b/i.test(t) && t.split(/\b(and|with)\b/i).length > 10) return false;
  return true;
}

async function resolveRecipeUrlFromIdea(name, websiteField) {
  const rawTitle = typeof name === 'string' ? name.trim() : '';
  const site = typeof websiteField === 'string' ? websiteField.trim() : '';
  const root = websiteLabelToRoot(site);
  if (!root) return '';

  const title = rawTitle.slice(0, 90);
  const out = await resolveRecipeArticleUrlCore(title || 'recipe', root);
  const u = out.url && String(out.url).trim() ? String(out.url).trim() : '';
  if (!u) return '';

  // Probe only to eliminate confirmed 404s; 403/429 bot blocks are not treated as fatal.
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 8000);
  try {
    const { status } = await probeRecipeUrl(u, ctrl.signal);
    if (status === 404) return '';
  } catch {
    /* ignore */
  } finally {
    clearTimeout(t);
  }
  return u;
}

/**
 * Keep GPT-provided direct article URLs; resolve missing/bad URLs via CSE (optional) + DDG HTML.
 * @param {string} content
 * @returns {Promise<string>}
 */
async function resolveRecipeUrlsInContentAsync(content) {
  const trimmed = content.trim();
  let parsed;
  try {
    parsed = JSON.parse(extractJsonArraySlice(trimmed));
  } catch {
    return trimmed;
  }
  if (!Array.isArray(parsed)) {
    return trimmed;
  }

  const concurrency = 8;
  const resolved = [];
  let resolvedCount = 0;
  let skipped = 0;

  for (let i = 0; i < parsed.length; i += concurrency) {
    const chunk = parsed.slice(i, i + concurrency);
    const part = await Promise.all(
      chunk.map(async (row) => {
        if (!row || typeof row !== 'object') return null;
        const name =
          (typeof row.name === 'string' && row.name.trim()) ||
          (typeof row.title === 'string' && row.title.trim()) ||
          '';
        const site = typeof row.website === 'string' ? row.website.trim() : '';
        if (!name || !site) return null;
        const url = await resolveRecipeUrlFromIdea(name, site);
        if (!url) return null;
        resolvedCount += 1;
        return { ...row, url };
      })
    );
    for (const r of part) {
      if (r) resolved.push(r);
      else skipped += 1;
      if (resolved.length >= TARGET_COUNT) break;
    }
    if (resolved.length >= TARGET_COUNT) break;
  }

  console.log(
    `[recipes] ideas=${parsed.length} resolved=${resolvedCount} skipped=${skipped} final=${resolved.length}`
  );
  return JSON.stringify(resolved.slice(0, TARGET_COUNT));
}

function tryParseRecipeArrayOrNull(rawContent) {
  const s = String(rawContent || '').trim();
  if (!s) return null;
  try {
    // Schema mode returns a JSON object: { recipes: [...] }
    const parsed = JSON.parse(s);
    if (Array.isArray(parsed)) return parsed;
    if (parsed && typeof parsed === 'object' && Array.isArray(parsed.recipes)) return parsed.recipes;
  } catch {
    /* fall through */
  }
  // Fallback: try to extract a JSON array slice from a chatty response.
  try {
    const slice = extractJsonArraySlice(s);
    const parsed = JSON.parse(slice);
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

async function fetchRecipesFromOpenAi(apiKey, phrase, signal, useSchema) {
  const body = {
    model: RECIPE_MODEL,
    messages: [{ role: 'user', content: buildRecipeUserPrompt(phrase) }],
    max_tokens: MAX_TOKENS,
    temperature: useSchema ? 0.35 : 0.65,
  };
  if (useSchema) {
    body.response_format = { type: 'json_schema', json_schema: RECIPE_JSON_SCHEMA };
  }
  const r = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    signal,
    headers: {
      Authorization: `Bearer ${apiKey.trim()}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  const text = await r.text();
  return { r, text };
}

/**
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 */
async function handleRecipesPost(req, res) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey || !String(apiKey).trim()) {
    return res.status(500).json({ error: 'Server missing OPENAI_API_KEY' });
  }

  const phrase = ingredientPhraseFromBody(req.body || {});
  if (!phrase) {
    return res.status(400).json({
      error: 'Body must include ingredients: {name}[] or ingredientNames: string[]',
    });
  }

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);

  try {
    // We may need multiple idea batches if CSE resolution yields < TARGET_COUNT.
    let allResolved = [];
    let batch = 0;
    let lastPreview = '';

    while (allResolved.length < TARGET_COUNT && batch < 3) {
      batch += 1;
      const attempt = await fetchRecipesFromOpenAi(apiKey, phrase, ctrl.signal, true);
      if (!attempt.r.ok) {
        return res.status(attempt.r.status).type('application/json').send(attempt.text);
      }
      let data;
      try {
        data = JSON.parse(attempt.text);
      } catch {
        return res.status(502).json({ error: 'OpenAI returned non-JSON' });
      }
      const content = data?.choices?.[0]?.message?.content;
      const parsedArray = typeof content === 'string' ? tryParseRecipeArrayOrNull(content) : null;
      if (!parsedArray) {
        lastPreview = typeof content === 'string' ? content.trim().slice(0, 280) : '';
        console.warn('[recipes] could not parse idea JSON array. preview=', lastPreview);
        continue;
      }
      const resolvedJson = await resolveRecipeUrlsInContentAsync(JSON.stringify(parsedArray));
      let resolvedBatch;
      try {
        resolvedBatch = JSON.parse(resolvedJson);
      } catch {
        resolvedBatch = [];
      }
      if (Array.isArray(resolvedBatch) && resolvedBatch.length) {
        for (const row of resolvedBatch) {
          if (allResolved.length >= TARGET_COUNT) break;
          allResolved.push(row);
        }
      }
    }

    if (allResolved.length === 0) {
      return res.json({ content: '[]' });
    }
    return res.json({ content: JSON.stringify(allResolved.slice(0, TARGET_COUNT)) });
  } catch (e) {
    const aborted = e?.name === 'AbortError' || String(e?.message || '').includes('abort');
    return res.status(aborted ? 504 : 502).json({
      error: aborted ? 'Recipe generation timed out' : 'Recipe generation failed',
    });
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { handleRecipesPost, buildRecipeUserPrompt, ingredientPhraseFromBody };
