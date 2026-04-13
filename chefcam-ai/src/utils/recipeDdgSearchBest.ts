/**
 * Resolve a publisher recipe deep link via DuckDuckGo HTML "site:" search.
 * Publisher search pages are often bot-blocked; DDG returns ranked links we can parse.
 */

import {
  canonicalPublisherRoot,
  isLikelyNonRecipeHubUrl,
  isLikelyPublisherSearchUrl,
} from './recipeSiteSearchUrl';

const DDG_HTML = 'https://html.duckduckgo.com/html/';
const FETCH_MS = 8000;

function ddgSiteOperator(canonicalRoot: string): string {
  switch (canonicalRoot) {
    case 'nytimes.com':
      return 'site:cooking.nytimes.com';
    case 'natashaskitchen.com':
      return 'site:www.natashaskitchen.com';
    case 'minimalistbaker.com':
      return 'site:minimalistbaker.com';
    case 'tasty.co':
      return 'site:tasty.co';
    default:
      return `site:www.${canonicalRoot}`;
  }
}

function normalizeHttpsUrl(raw: string): string | null {
  let u = raw.trim();
  if (u.startsWith('//')) u = `https:${u}`;
  if (!/^https?:\/\//i.test(u)) return null;
  try {
    const parsed = new URL(u);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (parsed.protocol === 'http:') {
      parsed.protocol = 'https:';
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

/** Extract redirect targets from DuckDuckGo HTML result links (uddg=…). */
function extractUddgTargets(html: string): string[] {
  const out: string[] = [];
  const re = /uddg=([^&"'<>]+)/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null) {
    try {
      const enc = m[1]!;
      const dec = decodeURIComponent(enc.replace(/\+/g, ' '));
      const norm = normalizeHttpsUrl(dec);
      if (norm) out.push(norm);
    } catch {
      /* skip malformed */
    }
  }
  return out;
}

function dedupePreserveOrder(urls: readonly string[]): string[] {
  const seen = new Set<string>();
  const r: string[] = [];
  for (const u of urls) {
    if (seen.has(u)) continue;
    seen.add(u);
    r.push(u);
  }
  return r;
}

function looksLikeSingleRecipeArticle(url: string, canonicalRoot: string): boolean {
  let u: URL;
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

/**
 * First DDG-ranked recipe article URL for this publisher + query, or null.
 */
export async function fetchBestRecipeArticleFromDdg(
  canonicalRoot: string,
  recipeTitleQuery: string,
  signal?: AbortSignal
): Promise<string | null> {
  const q = recipeTitleQuery.trim();
  if (!q) return null;

  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), FETCH_MS);
  const onAbort = () => ctrl.abort();
  if (signal) {
    if (signal.aborted) ctrl.abort();
    else signal.addEventListener('abort', onAbort, { once: true });
  }

  try {
    const siteQ = `${ddgSiteOperator(canonicalRoot)} ${q}`;
    const ddgUrl = `${DDG_HTML}?q=${encodeURIComponent(siteQ)}`;
    const res = await fetch(ddgUrl, {
      method: 'GET',
      signal: ctrl.signal,
      headers: {
        Accept: 'text/html;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
        'User-Agent':
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
      },
    });
    if (!res.ok) return null;
    const html = await res.text();
    const candidates = dedupePreserveOrder(extractUddgTargets(html));
    for (const u of candidates) {
      if (looksLikeSingleRecipeArticle(u, canonicalRoot)) {
        return u;
      }
    }
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(t);
    if (signal) signal.removeEventListener('abort', onAbort);
  }
}
