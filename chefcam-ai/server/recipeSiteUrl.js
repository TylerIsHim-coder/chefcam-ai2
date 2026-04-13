/**
 * Publisher outbound search URLs (keep aligned with src/utils/recipeSiteSearchUrl.ts).
 * Uses Google site: scoped search so taps land on useful SERPs instead of brittle on-site search pages.
 */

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

/**
 * @param {string} canonicalRoot - e.g. natashaskitchen.com
 * @param {string} query - recipe title / search tokens
 * @returns {string} https://www.google.com/search?q=site%3A... (full query encodeURIComponent)
 */
function buildRecipeSiteSearchUrl(canonicalRoot, query) {
  const root = String(canonicalRoot || '')
    .trim()
    .toLowerCase()
    .replace(/^www\./, '');
  const qPart = String(query || '').trim() || 'recipes';
  const fullQuery = `site:${root} ${qPart} recipe`.replace(/\s+/g, ' ').trim();
  return `https://www.google.com/search?q=${encodeURIComponent(fullQuery)}`;
}

function canonicalPublisherRoot(host) {
  const h = String(host || '')
    .replace(/^www\./, '')
    .toLowerCase()
    .trim();
  for (const d of RECIPE_PUBLISHER_ROOTS) {
    if (h === d || h.endsWith(`.${d}`)) return d;
  }
  return null;
}

/** Short search query from a recipe title (mirrors app’s sanitized builder, simplified). */
function buildSanitizedRecipeSearchQuery(title) {
  return (title || '').replace(/\s+/g, ' ').trim().slice(0, 100) || 'recipes';
}

const SOURCE_TO_ROOT = [
  [/allrecipe/i, 'allrecipes.com'],
  [/food\s*network/i, 'foodnetwork.com'],
  [/epicurious/i, 'epicurious.com'],
  [/natasha/i, 'natashaskitchen.com'],
  [/^tasty$/i, 'tasty.co'],
  [/tasty\.co/i, 'tasty.co'],
  [/simply\s*recipe/i, 'simplyrecipes.com'],
  [/serious\s*eat/i, 'seriouseats.com'],
  [/bbc\s*good\s*food/i, 'bbcgoodfood.com'],
  [/bon\s*app/i, 'bonappetit.com'],
  [/nyt|new\s*york\s*times|cooking\.nytimes/i, 'nytimes.com'],
  [/half\s*baked\s*harvest/i, 'halfbakedharvest.com'],
  [/minimalist\s*baker/i, 'minimalistbaker.com'],
  [/delish/i, 'delish.com'],
  [/pioneer\s*woman/i, 'thepioneerwoman.com'],
  [/skinnytaste/i, 'skinnytaste.com'],
  [/budget\s*bytes/i, 'budgetbytes.com'],
  [/cookie\s*(and|&)\s*kate/i, 'cookieandkate.com'],
  [/love\s*(and|&)\s*lemons/i, 'loveandlemons.com'],
  [/gimme\s*some\s*oven|gimmesomeoven/i, 'gimmesomeoven.com'],
];

/**
 * Map free-text website name, URL, or hostname to an allowlisted publisher root.
 * @param {string} website
 * @returns {string|null}
 */
function websiteLabelToRoot(website) {
  const t = String(website || '').trim();
  if (!t) return null;

  const firstSegment = t.split('/')[0] ?? t;
  const looksLikeHost = firstSegment.includes('.') && !/\s/.test(firstSegment);
  if (looksLikeHost) {
    try {
      const normalized = /^https?:\/\//i.test(t) ? t : `https://${t}`;
      const host = new URL(normalized).hostname.replace(/^www\./, '').toLowerCase();
      const fromHost = canonicalPublisherRoot(host);
      if (fromHost) return fromHost;
    } catch {
      const bare = t
        .replace(/^https?:\/\//i, '')
        .replace(/^www\./i, '')
        .split('/')[0]
        ?.toLowerCase()
        .trim();
      if (bare) {
        const fromBare = canonicalPublisherRoot(bare);
        if (fromBare) return fromBare;
      }
    }
  }

  for (const [re, root] of SOURCE_TO_ROOT) {
    if (re.test(t)) return root;
  }
  return null;
}

module.exports = {
  RECIPE_PUBLISHER_ROOTS,
  buildRecipeSiteSearchUrl,
  buildSanitizedRecipeSearchQuery,
  canonicalPublisherRoot,
  websiteLabelToRoot,
};
