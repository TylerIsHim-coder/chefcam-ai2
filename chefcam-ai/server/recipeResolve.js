/**
 * Lightweight URL reachability for recipe cards. Keep allowed hosts in sync with
 * `src/utils/recipeSiteSearchUrl.ts` → RECIPE_PUBLISHER_ROOTS.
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

function isAllowedRecipeHost(hostname) {
  const host = String(hostname || '')
    .replace(/^www\./, '')
    .toLowerCase();
  return RECIPE_PUBLISHER_ROOTS.some(
    (root) => host === root || host.endsWith('.' + root)
  );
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

async function handleRecipeResolve(req, res) {
  const url = req.body?.url;
  if (typeof url !== 'string' || !url.trim()) {
    return res.status(400).json({ error: 'Body must include url: string' });
  }
  let u;
  try {
    u = new URL(url.trim());
  } catch {
    return res.status(400).json({ error: 'Invalid url' });
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') {
    return res.status(400).json({ error: 'Only http(s) URLs are allowed' });
  }
  if (!isAllowedRecipeHost(u.hostname)) {
    return res.status(403).json({ ok: false, error: 'Host not in recipe allowlist' });
  }

  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 9000);
  try {
    const { ok, status, finalUrl } = await probeRecipeUrl(u.toString(), ctrl.signal);
    clearTimeout(t);
    return res.json({ ok, status, finalUrl: ok ? finalUrl : undefined });
  } catch (e) {
    clearTimeout(t);
    return res.json({
      ok: false,
      error: typeof e?.message === 'string' ? e.message : 'probe failed',
    });
  }
}

module.exports = { handleRecipeResolve };
