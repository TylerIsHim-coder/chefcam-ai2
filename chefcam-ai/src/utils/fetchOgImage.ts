const MAX_HTML_CHARS = 450_000;
const FETCH_TIMEOUT_MS = 16_000;

/** In-memory cache so detail meta + cover can share one HTML-derived URL list per recipe page. */
const recipeImageUrlCache = new Map<string, string[]>();

export function primeRecipePageImageUrls(pageUrl: string, urls: readonly string[]): void {
  recipeImageUrlCache.set(pageUrl.trim(), [...urls]);
}

function decodeBasicEntities(s: string): string {
  return s
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/gi, "'")
    .replace(/&#x2F;/gi, '/');
}

function absolutize(raw: string, baseUrl: string): string {
  const u = decodeBasicEntities(raw.trim());
  if (!u) return '';
  try {
    return new URL(u, baseUrl).href;
  } catch {
    return '';
  }
}

function isSafeHttpUrl(href: string): boolean {
  try {
    const u = new URL(href);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

function pushUnique(out: string[], href: string, baseUrl: string): void {
  const absolute = absolutize(href, baseUrl);
  if (!absolute || !isSafeHttpUrl(absolute)) return;
  if (!out.includes(absolute)) out.push(absolute);
}

/**
 * 1) og:image (any variant), 2) twitter:image (if not already same as og),
 * 3) first <img> in body with width & height attributes both ≥ 400.
 */
export function getOrderedRecipeImageUrls(html: string, baseUrl: string): string[] {
  const slice = html.length > MAX_HTML_CHARS ? html.slice(0, MAX_HTML_CHARS) : html;
  const out: string[] = [];

  const ogPatterns: RegExp[] = [
    /<meta[^>]+property\s*=\s*["']og:image["'][^>]+content\s*=\s*["']([^"']+)["']/i,
    /<meta[^>]+content\s*=\s*["']([^"']+)["'][^>]+property\s*=\s*["']og:image["']/i,
    /<meta[^>]+property\s*=\s*["']og:image:url["'][^>]+content\s*=\s*["']([^"']+)["']/i,
    /<meta[^>]+content\s*=\s*["']([^"']+)["'][^>]+property\s*=\s*["']og:image:url["']/i,
  ];
  for (const re of ogPatterns) {
    const m = slice.match(re);
    if (m?.[1]) {
      pushUnique(out, m[1].trim(), baseUrl);
      break;
    }
  }

  const twPatterns: RegExp[] = [
    /<meta[^>]+name\s*=\s*["']twitter:image["'][^>]+content\s*=\s*["']([^"']+)["']/i,
    /<meta[^>]+content\s*=\s*["']([^"']+)["'][^>]+name\s*=\s*["']twitter:image["']/i,
    /<meta[^>]+name\s*=\s*["']twitter:image:src["'][^>]+content\s*=\s*["']([^"']+)["']/i,
    /<meta[^>]+content\s*=\s*["']([^"']+)["'][^>]+name\s*=\s*["']twitter:image:src["']/i,
  ];
  for (const re of twPatterns) {
    const m = slice.match(re);
    if (m?.[1]) {
      pushUnique(out, m[1].trim(), baseUrl);
      break;
    }
  }

  const bodyStart = slice.search(/<body\b/i);
  const bodySlice = bodyStart >= 0 ? slice.slice(bodyStart) : slice;
  const imgRe = /<img\b[^>]*>/gi;
  let im: RegExpExecArray | null;
  while ((im = imgRe.exec(bodySlice)) !== null) {
    const tag = im[0];
    const wM = tag.match(/\bwidth\s*=\s*["']?(\d+)/i);
    const hM = tag.match(/\bheight\s*=\s*["']?(\d+)/i);
    const w = wM ? parseInt(wM[1]!, 10) : 0;
    const h = hM ? parseInt(hM[1]!, 10) : 0;
    if (w < 400 || h < 400) continue;
    const srcM =
      tag.match(/\bsrc\s*=\s*["']([^"']+)["']/i) ||
      tag.match(/\bdata-src\s*=\s*["']([^"']+)["']/i) ||
      tag.match(/\bdata-lazy-src\s*=\s*["']([^"']+)["']/i);
    if (srcM?.[1]) pushUnique(out, srcM[1].trim(), baseUrl);
  }

  return out;
}

/**
 * Fetches a recipe page and returns image URLs in priority order:
 * og:image → twitter:image → large body images (≥400×400 from tag attrs).
 */
export async function fetchRecipePageImageUrls(pageUrl: string): Promise<string[]> {
  const trimmed = pageUrl.trim();
  if (!/^https:\/\//i.test(trimmed)) return [];

  const cached = recipeImageUrlCache.get(trimmed);
  if (cached) return cached;

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(trimmed, {
      signal: ctrl.signal,
      redirect: 'follow',
      headers: {
        Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
        'User-Agent':
          'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
      },
    });
    if (!res.ok) return [];
    const text = await res.text();
    const urls = getOrderedRecipeImageUrls(text, trimmed);
    recipeImageUrlCache.set(trimmed, urls);
    return urls;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

/** @deprecated Prefer fetchRecipePageImageUrls — kept for older call sites. */
export async function fetchOgImageUrl(pageUrl: string): Promise<string | null> {
  const urls = await fetchRecipePageImageUrls(pageUrl);
  return urls[0] ?? null;
}
