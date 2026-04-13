/**
 * Build stable site-search URLs for recipe publishers (fallback when no direct article URL is available).
 */

export const RECIPE_PUBLISHER_ROOTS = [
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
] as const;

const ROOTS = RECIPE_PUBLISHER_ROOTS as readonly string[];

export const PUBLISHER_DISPLAY_NAME: Record<string, string> = {
  'allrecipes.com': 'Allrecipes',
  'foodnetwork.com': 'Food Network',
  'epicurious.com': 'Epicurious',
  'natashaskitchen.com': "Natasha's Kitchen",
  'tasty.co': 'Tasty',
  'simplyrecipes.com': 'Simply Recipes',
  'seriouseats.com': 'Serious Eats',
  'bbcgoodfood.com': 'BBC Good Food',
  'bonappetit.com': 'Bon Appétit',
  'nytimes.com': 'NYT Cooking',
  'halfbakedharvest.com': 'Half Baked Harvest',
  'minimalistbaker.com': 'Minimalist Baker',
  'delish.com': 'Delish',
  'thepioneerwoman.com': 'The Pioneer Woman',
  'skinnytaste.com': 'Skinnytaste',
  'budgetbytes.com': 'Budget Bytes',
  'cookieandkate.com': 'Cookie and Kate',
  'loveandlemons.com': 'Love and Lemons',
  'gimmesomeoven.com': 'Gimme Some Oven',
};

export function isAllowedPublisherRoot(host: string): boolean {
  if (!host) return false;
  const h = host.replace(/^www\./, '').toLowerCase();
  return ROOTS.some((d) => h === d || h.endsWith(`.${d}`));
}

export function canonicalPublisherRoot(host: string): string | null {
  const h = host.replace(/^www\./, '').toLowerCase();
  for (const d of RECIPE_PUBLISHER_ROOTS) {
    if (h === d || h.endsWith(`.${d}`)) return d;
  }
  return null;
}

export function publisherDisplayName(root: string, sourceFallback?: string): string {
  return PUBLISHER_DISPLAY_NAME[root] ?? sourceFallback?.trim() ?? root;
}

/** Query string passed to each site’s search (title + scan context). */
export function buildRecipeSearchQuery(
  title: string,
  primaryIngredient: string,
  scanNames: readonly string[]
): string {
  const chunks: string[] = [title.replace(/\s+/g, ' ').trim()];
  const blob = chunks[0]!.toLowerCase();
  const push = (raw: string) => {
    const t = raw.trim();
    if (t.length < 2) return;
    const low = t.toLowerCase();
    if (blob.includes(low)) return;
    chunks.push(t);
  };
  if (primaryIngredient && primaryIngredient !== 'mixed') {
    push(primaryIngredient);
  }
  for (const n of scanNames) {
    if (chunks.join(' ').length > 160) break;
    push(n);
  }
  return chunks.join(' ').trim().slice(0, 180) || 'recipes';
}

const NON_FOOD_SEARCH_RE =
  /\b(bottle|bottles|cans?|jar|jars|package|packages|container|containers|label|labels|receipt|plastic|glass|cap|caps|lid|lids|box|boxes|carton|cartons|tray|trays|wrapper|wrappers)\b/i;

function titleSignificantWords(titleLower: string): Set<string> {
  return new Set(
    titleLower
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 3)
  );
}

/** True when every word (length ≥3) of `phrase` appears in `titleWords`. */
function phraseAlreadyInTitleWords(phrase: string, titleWords: Set<string>): boolean {
  const words = phrase
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3);
  if (words.length === 0) return false;
  return words.every((w) => titleWords.has(w));
}

/**
 * Short site-search query: recipe title + primary + a few **curated** food tokens only.
 * Avoids stuffing raw vision lines (e.g. packaging) into Allrecipes/Food Network search.
 * Descriptive titles get fewer extra tokens so publishers are not queried with long junk strings.
 */
export function buildSanitizedRecipeSearchQuery(
  title: string,
  primaryIngredient: string,
  foodTokens: readonly string[]
): string {
  const head = title.replace(/\s+/g, ' ').trim().slice(0, 56);
  const chunks: string[] = head ? [head] : ['recipes'];
  const blob = chunks.join(' ').toLowerCase();
  const titleWords = titleSignificantWords(blob);
  const wordCount = head.split(/\s+/).filter(Boolean).length;
  const descriptive = head.length >= 32 || wordCount >= 5;
  const maxExtraTokens = descriptive ? 1 : 3;
  const maxChunkLen = descriptive ? 68 : 92;
  const finalCap = descriptive ? 70 : 100;

  const push = (raw: string) => {
    const t = raw.trim();
    if (t.length < 2 || NON_FOOD_SEARCH_RE.test(t)) return;
    const low = t.toLowerCase();
    if (blob.includes(low)) return;
    if (phraseAlreadyInTitleWords(t, titleWords)) return;
    chunks.push(t);
  };

  if (
    primaryIngredient &&
    primaryIngredient !== 'mixed' &&
    !NON_FOOD_SEARCH_RE.test(primaryIngredient) &&
    (!descriptive || !phraseAlreadyInTitleWords(primaryIngredient, titleWords))
  ) {
    push(primaryIngredient);
  }
  let added = 0;
  for (const tok of foodTokens) {
    if (chunks.join(' ').length > maxChunkLen || added >= maxExtraTokens) break;
    const before = chunks.length;
    push(tok);
    if (chunks.length > before) added += 1;
  }
  return chunks.join(' ').trim().slice(0, finalCap) || 'recipes';
}

/**
 * Google scoped search for a publisher (matches server/recipeSiteUrl.js).
 * Example: https://www.google.com/search?q=site%3Anatashaskitchen.com+tomato+rice+cakes+recipe
 */
export function buildRecipeSiteSearchUrl(canonicalRoot: string, query: string): string {
  const root = canonicalRoot.trim().toLowerCase().replace(/^www\./, '');
  const qPart = query.trim() || 'recipes';
  const fullQuery = `site:${root} ${qPart} recipe`.replace(/\s+/g, ' ').trim();
  return `https://www.google.com/search?q=${encodeURIComponent(fullQuery)}`;
}

function hostOfUrl(url: string): string {
  try {
    return new URL(url.trim()).hostname.replace(/^www\./, '').toLowerCase();
  } catch {
    return '';
  }
}

/** True when URL is a publisher search / filter page (not a single-recipe article). */
export function isLikelyPublisherSearchUrl(url: string): boolean {
  try {
    const u = new URL(url.trim());
    if (u.searchParams.has('q') || u.searchParams.has('s')) return true;
    const p = u.pathname.toLowerCase();
    if (p.includes('/search')) return true;
  } catch {
    /* ignore */
  }
  return false;
}

/** Google/Bing/DuckDuckGo search result pages — not a recipe article. */
export function isLikelySearchEngineResultsUrl(url: string): boolean {
  try {
    const u = new URL(url.trim());
    const h = u.hostname.replace(/^www\./, '').toLowerCase();
    if (h === 'google.com' && (u.pathname.includes('/search') || u.searchParams.has('q'))) {
      return true;
    }
    if (h === 'bing.com' && u.pathname.includes('/search')) return true;
    if (
      (h === 'duckduckgo.com' || h === 'duck.co') &&
      u.searchParams.has('q') &&
      (u.pathname === '/' || u.pathname === '/lite/' || u.pathname.startsWith('/?'))
    ) {
      return true;
    }
  } catch {
    /* ignore */
  }
  return false;
}

/** Path looks like a cookbook index, category hub, or collection — not one recipe article. */
const NON_RECIPE_PATH_RE =
  /\/(cookbook|category|categories|collections?|collection|tag|tags|index|archive|archives|topics?|meal-?plans?|shop|store|guides?)\b/i;

export function isLikelyNonRecipeHubUrl(url: string): boolean {
  if (isLikelyPublisherSearchUrl(url)) return true;
  try {
    const u = new URL(url.trim());
    const p = u.pathname.toLowerCase();
    if (NON_RECIPE_PATH_RE.test(p)) return true;
  } catch {
    /* ignore */
  }
  return false;
}

/** Title looks like a site section / index, not a named dish. */
export function isLikelyNonRecipeHubTitle(title: string): boolean {
  const t = title.trim();
  if (!t) return true;
  if (/\|\s*cookbook\s+index\b/i.test(t)) return true;
  if (/\b(cookbook|recipe)\s+index\b/i.test(t)) return true;
  if (/^weeknight\s+meals?$/i.test(t)) return true;
  if (/^meal\s+plans?$/i.test(t)) return true;
  if (/^dinner\s+ideas?$/i.test(t)) return true;
  if (/^browse(\s+recipes)?$/i.test(t)) return true;
  return false;
}

/** Button / link copy for opening a recipe page in the browser. */
export function recipeSearchOutboundLabel(url: string, siteLabel: string): string {
  const host = hostOfUrl(url);
  const root = canonicalPublisherRoot(host);
  const pretty = root ? publisherDisplayName(root, siteLabel) : siteLabel.trim() || 'site';
  return `View recipe on ${pretty}`;
}

const SOURCE_TO_ROOT: [RegExp, string][] = [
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

/** Infer publisher root from free-text source label when URL / publisher_domain missing. */
export function inferPublisherRootFromSource(source: string): string | null {
  const s = source.trim();
  if (!s) return null;
  for (const [re, root] of SOURCE_TO_ROOT) {
    if (re.test(s)) return root;
  }
  return null;
}

/**
 * Map a model `website` field (hostname like foodnetwork.com, optional scheme/path, or display brand) to an allowlisted publisher root.
 */
export function websiteFieldToCanonicalRoot(website: string): string | null {
  const t = website.trim();
  if (!t) return null;

  const firstSegment = t.split('/')[0] ?? t;
  const looksLikeHost = firstSegment.includes('.') && !/\s/u.test(firstSegment);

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

  return inferPublisherRootFromSource(t);
}
