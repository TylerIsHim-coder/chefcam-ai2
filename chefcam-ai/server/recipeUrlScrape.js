/**
 * Legacy export: direct article resolution lives in recipeArticleResolve.js.
 */

const { resolveRecipeArticleUrlCore } = require('./recipeArticleResolve');
const cheerio = require('cheerio');

const UA =
  'Mozilla/5.0 (compatible; ChefCamRecipeBot/1.0; +https://chefcam.ai) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

const EXCLUDE_PATH =
  /\/(search|tag|tags|category|categories|author|authors|shop|cart|checkout|account|login|signup|wp-admin|feed|rss|api|graphql|assets|static|fonts)(\/|$)/i;

const HUB_PATH =
  /\/(cookbook|category|categories|collections?|collection|topics?|meal-?plans?|guides?|videos?)(\/|$)/i;

function rootHostPattern(root) {
  const base = root.replace(/^www\./, '').toLowerCase();
  return new RegExp(`(^|\\.)${base.replace(/\./g, '\\.')}$`, 'i');
}

function sameSite(hostname, root) {
  const h = String(hostname || '')
    .replace(/^www\./, '')
    .toLowerCase();
  return rootHostPattern(root).test(h);
}

function scoreRecipePath(pathname, root) {
  const p = pathname.toLowerCase();
  if (!p || p === '/') return -100;
  if (EXCLUDE_PATH.test(p)) return -50;
  if (HUB_PATH.test(p)) return -30;
  if (p.includes('/search')) return -50;
  if (p.includes('?s=') || p.includes('&s=')) return -40;

  let score = 5 + Math.min(p.split('/').filter(Boolean).length, 6);

  if (/\/recipe(s)?\//i.test(p)) score += 35;
  if (/\/article\//i.test(p)) score += 18;
  if (root === 'bbcgoodfood.com' && /\/recipes\//i.test(p)) score += 28;
  if (root === 'epicurious.com' && /\/recipes?\/food\/views\//i.test(p)) score += 25;
  if (root === 'nytimes.com' && /\/recipes\//i.test(p)) score += 30;
  if (root === 'foodnetwork.com' && /\/recipes\//i.test(p)) score += 30;
  if (root === 'allrecipes.com' && /\/recipe\//i.test(p)) score += 35;
  if (root === 'bonappetit.com' && /\/recipe\//i.test(p)) score += 30;
  if (root === 'delish.com' && /\/cooking\//i.test(p)) score += 15;
  if (root === 'tasty.co' && /\/article\//i.test(p)) score += 20;

  const wpRoots = new Set([
    'natashaskitchen.com',
    'halfbakedharvest.com',
    'minimalistbaker.com',
    'thepioneerwoman.com',
    'skinnytaste.com',
    'budgetbytes.com',
    'cookieandkate.com',
    'loveandlemons.com',
    'gimmesomeoven.com',
  ]);
  if (wpRoots.has(root)) {
    const depth = p.split('/').filter(Boolean).length;
    if (depth >= 1 && depth <= 4 && !/^\/(page|\d+)\/?$/i.test(p)) score += 12;
    if (/-/.test(p) && depth >= 2) score += 8;
  }

  if (root === 'simplyrecipes.com' && depthOk(p, 2, 5)) score += 15;
  if (root === 'seriouseats.com' && depthOk(p, 2, 5)) score += 15;

  return score;
}

function depthOk(p, min, max) {
  const d = p.split('/').filter(Boolean).length;
  return d >= min && d <= max;
}

/**
 * @param {string} html
 * @param {string} pageUrl - final URL after redirects
 * @param {string} root - e.g. allrecipes.com
 * @returns {string|null}
 */
function pickBestRecipeUrlFromHtml(html, pageUrl, root) {
  let $;
  try {
    $ = cheerio.load(html, { decodeEntities: true });
  } catch {
    return null;
  }

  let base;
  try {
    base = new URL(pageUrl);
  } catch {
    return null;
  }

  const candidates = new Map();

  $('a[href]').each((_, el) => {
    const raw = $(el).attr('href');
    if (!raw || raw.startsWith('#') || raw.startsWith('javascript:')) return;
    let abs;
    try {
      abs = new URL(raw.trim(), base);
    } catch {
      return;
    }
    if (abs.protocol !== 'http:' && abs.protocol !== 'https:') return;
    if (!sameSite(abs.hostname, root)) return;
    const key = abs.href.split('#')[0];
    const sc = scoreRecipePath(abs.pathname, root);
    if (sc < 8) return;
    const prev = candidates.get(key);
    if (prev == null || sc > prev) candidates.set(key, sc);
  });

  let bestUrl = null;
  let bestScore = 0;
  for (const [u, sc] of candidates) {
    if (sc > bestScore) {
      bestScore = sc;
      bestUrl = u;
    }
  }
  return bestUrl;
}

/**
 * @param {string} recipeName
 * @param {string} websiteLabel
 * @returns {Promise<{ url: string; fallback: boolean; root?: string }>}
 */
async function resolveRecipeArticleUrl(recipeName, websiteLabel) {
  return resolveRecipeArticleUrlCore(recipeName, websiteLabel);
}

module.exports = { resolveRecipeArticleUrl, pickBestRecipeUrlFromHtml };
