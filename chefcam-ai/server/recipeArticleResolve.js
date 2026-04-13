/**
 * Resolve a direct publisher recipe article URL (no SERPs, no publisher search hubs).
 * Primary mechanism: Google Programmable Search (Custom Search JSON API) constrained to the allowlist.
 */

const {
  websiteLabelToRoot,
  buildSanitizedRecipeSearchQuery,
  canonicalPublisherRoot,
} = require('./recipeSiteUrl');

const CSE_FETCH_MS = 10_000;

function isGoogleWebSearchUrl(url) {
  try {
    const u = new URL(String(url || '').trim());
    const h = u.hostname.replace(/^www\./, '').toLowerCase();
    if (h !== 'google.com') return false;
    if (u.pathname.startsWith('/search')) return true;
    if (u.searchParams.has('q')) return true;
    return false;
  } catch {
    return false;
  }
}

function isLikelyPublisherSearchUrl(url) {
  try {
    const u = new URL(String(url || '').trim());
    if (u.searchParams.has('q') || u.searchParams.has('s')) return true;
    if (u.pathname.toLowerCase().includes('/search')) return true;
  } catch {
    /* ignore */
  }
  return false;
}

const NON_RECIPE_PATH_RE =
  /\/(cookbook|category|categories|collections?|collection|tag|tags|index|archive|archives|topics?|meal-?plans?|shop|store|guides?)\b/i;

function isLikelyNonRecipeHubUrl(url) {
  if (isLikelyPublisherSearchUrl(url)) return true;
  try {
    const u = new URL(String(url || '').trim());
    if (NON_RECIPE_PATH_RE.test(u.pathname)) return true;
  } catch {
    /* ignore */
  }
  return false;
}

function urlMatchesPublisherRoot(href, root) {
  try {
    const h = new URL(href).hostname.replace(/^www\./, '').toLowerCase();
    return canonicalPublisherRoot(h) === root;
  } catch {
    return false;
  }
}

function cseSiteOperator(canonicalRoot) {
  switch (canonicalRoot) {
    case 'nytimes.com':
      return 'site:cooking.nytimes.com';
    case 'natashaskitchen.com':
      return 'site:natashaskitchen.com';
    default:
      return `site:${canonicalRoot}`;
  }
}

function looksLikeSingleRecipeArticle(url, canonicalRoot) {
  let u;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  const pathname = u.pathname;
  if (canonicalPublisherRoot(u.hostname) !== canonicalRoot) return false;
  if (isLikelyPublisherSearchUrl(url) || isLikelyNonRecipeHubUrl(url)) return false;

  const p = pathname.toLowerCase();
  if (p.length < 12) return false;
  if (/\/(video|videos|gallery|galleries|shop|store)\b/i.test(p)) return false;

  if (canonicalRoot === 'allrecipes.com') {
    if (/\/recipe\/\d+\//i.test(pathname)) return true;
    if (/-recipe-\d+/i.test(pathname)) return true;
    if (/-\d{5,}\/?$/i.test(pathname)) return true;
    if (p.includes('/recipe/')) return true;
    return false;
  }

  if (p.includes('/recipe')) return true;
  if (canonicalRoot === 'bbcgoodfood.com' && p.includes('/recipes/')) return true;
  if (canonicalRoot === 'nytimes.com' && p.includes('/recipes/')) return true;
  if (canonicalRoot === 'bonappetit.com' && p.includes('/recipe')) return true;
  if (canonicalRoot === 'epicurious.com' && p.includes('/recipe')) return true;
  if (/\/\d{4}\/\d{2}\//.test(pathname) && pathname.length > 28) return true;

  const depth = pathname.split('/').filter(Boolean).length;
  return depth >= 3 && pathname.length > 30;
}

function isAcceptableResolvedArticleUrl(link, root) {
  if (!link || typeof link !== 'string') return false;
  const t = link.trim();
  if (!/^https:\/\//i.test(t)) return false;
  if (isGoogleWebSearchUrl(t)) return false;
  if (!urlMatchesPublisherRoot(t, root)) return false;
  if (isLikelyPublisherSearchUrl(t)) return false;
  if (isLikelyNonRecipeHubUrl(t)) return false;
  return looksLikeSingleRecipeArticle(t, root);
}

/** When CSE returns real article URLs that fail strict path heuristics, still prefer a vetted link over null. */
function isAcceptableResolvedArticleUrlRelaxed(link, root) {
  if (!link || typeof link !== 'string') return false;
  const t = link.trim();
  if (!/^https:\/\//i.test(t)) return false;
  if (isGoogleWebSearchUrl(t)) return false;
  if (!urlMatchesPublisherRoot(t, root)) return false;
  if (isLikelyPublisherSearchUrl(t)) return false;
  if (isLikelyNonRecipeHubUrl(t)) return false;
  try {
    const u = new URL(t);
    const p = u.pathname.toLowerCase();
    if (p.length < 10) return false;
    if (/\/(video|videos|gallery|galleries|shop|store)\b/i.test(p)) return false;
    const depth = p.split('/').filter(Boolean).length;
    return depth >= 2;
  } catch {
    return false;
  }
}

function hasPlausibleRecipeUrl(url) {
  if (typeof url !== 'string') return false;
  const t = url.trim();
  return t.length > 0 && /^https?:\/\//i.test(t);
}

/**
 * Replace model URL when empty, invalid, Google SERP, or publisher search hub.
 * @param {string} url
 * @returns {boolean}
 */
function shouldReplaceRecipeUrl(url) {
  if (!hasPlausibleRecipeUrl(url)) return true;
  if (isGoogleWebSearchUrl(url)) return true;
  if (isLikelyPublisherSearchUrl(url)) return true;
  return false;
}

/**
 * @param {string} recipeName
 * @param {string} root - canonical publisher root
 * @returns {Promise<string|null>}
 */
async function findRecipeArticleUrlCse(recipeName, root) {
  const key = process.env.GOOGLE_SEARCH_API_KEY || process.env.GOOGLE_API_KEY;
  const cx = process.env.GOOGLE_CSE_ID;
  if (!key || !String(key).trim() || !cx || !String(cx).trim()) return null;

  const q = `${buildSanitizedRecipeSearchQuery(recipeName)} ${cseSiteOperator(root)}`
    .replace(/\s+/g, ' ')
    .trim();
  const apiUrl =
    `https://www.googleapis.com/customsearch/v1?` +
    new URLSearchParams({
      key: String(key).trim(),
      cx: String(cx).trim(),
      q,
      num: '10',
    }).toString();

  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), CSE_FETCH_MS);
  try {
    const res = await fetch(apiUrl, { signal: ctrl.signal });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = data?.error;
      console.warn(
        `[recipe-cse] HTTP ${res.status} root=${root} q=${q.slice(0, 120)}`,
        err ? JSON.stringify(err) : ''
      );
      return null;
    }
    if (data?.error) {
      console.warn(`[recipe-cse] API error root=${root}`, JSON.stringify(data.error));
      return null;
    }
    const items = Array.isArray(data.items) ? data.items : [];
    const firstLink = typeof items[0]?.link === 'string' ? items[0].link : '';
    for (const it of items) {
      const link = it?.link;
      if (typeof link === 'string' && isAcceptableResolvedArticleUrl(link, root)) {
        return link.trim();
      }
    }
    for (const it of items) {
      const link = it?.link;
      if (typeof link === 'string' && isAcceptableResolvedArticleUrlRelaxed(link, root)) {
        return link.trim();
      }
    }
    if (!items.length) {
      console.warn(`[recipe-cse] empty items root=${root} q=${q.slice(0, 120)}`);
    } else if (firstLink) {
      console.warn(
        `[recipe-cse] no acceptable link root=${root} first=${firstLink.slice(0, 140)}`
      );
    }
    return null;
  } catch (e) {
    console.warn(`[recipe-cse] fetch failed root=${root}`, e?.message || e);
    return null;
  } finally {
    clearTimeout(t);
  }
}

/**
 * @param {string} recipeName
 * @param {string} websiteLabel
 * @returns {Promise<{ url: string; fallback: boolean; root?: string }>}
 */
async function resolveRecipeArticleUrlCore(recipeName, websiteLabel) {
  const root = websiteLabelToRoot(websiteLabel);
  if (!root) {
    return { url: '', fallback: true };
  }

  const cse = await findRecipeArticleUrlCse(recipeName, root);
  if (cse) return { url: cse, fallback: false, root };

  return { url: '', fallback: true, root };
}

module.exports = {
  resolveRecipeArticleUrlCore,
  shouldReplaceRecipeUrl,
  isGoogleWebSearchUrl,
  isLikelyPublisherSearchUrl,
  isAcceptableResolvedArticleUrl,
  isAcceptableResolvedArticleUrlRelaxed,
  findRecipeArticleUrlCse,
};
