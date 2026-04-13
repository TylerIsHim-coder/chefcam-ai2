import { getOrderedRecipeImageUrls, primeRecipePageImageUrls } from '../utils/fetchOgImage';

const MAX_HTML_CHARS = 550_000;
const FETCH_TIMEOUT_MS = 16_000;

export type RecipeDetailMeta = {
  url: string;
  status: number | null;
  title: string | null;
  description: string | null;
  imageUrl: string | null;
  siteName: string | null;
  /** 0–5 for display */
  ratingValue: number | null;
  ratingCount: number | null;
  calories: number | null;
  proteinG: number | null;
  carbsG: number | null;
  fatG: number | null;
  /** From JSON-LD `recipeIngredient` when present */
  ingredients: string[];
};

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

function extractMetaProperty(html: string, property: string): string | null {
  const esc = property.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const patterns = [
    new RegExp(`<meta[^>]+property=["']${esc}["'][^>]+content=["']([^"']+)["']`, 'i'),
    new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+property=["']${esc}["']`, 'i'),
  ];
  const slice = html.length > MAX_HTML_CHARS ? html.slice(0, MAX_HTML_CHARS) : html;
  for (const re of patterns) {
    const m = slice.match(re);
    if (m?.[1]) {
      const v = m[1].trim();
      if (v) return decodeBasicEntities(v);
    }
  }
  return null;
}

function extractMetaName(html: string, name: string): string | null {
  const esc = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const patterns = [
    new RegExp(`<meta[^>]+name=["']${esc}["'][^>]+content=["']([^"']+)["']`, 'i'),
    new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+name=["']${esc}["']`, 'i'),
  ];
  const slice = html.length > MAX_HTML_CHARS ? html.slice(0, MAX_HTML_CHARS) : html;
  for (const re of patterns) {
    const m = slice.match(re);
    if (m?.[1]) {
      const v = m[1].trim();
      if (v) return decodeBasicEntities(v);
    }
  }
  return null;
}

function parseEnergyCalories(s: string): number | null {
  const t = s.toLowerCase().replace(/,/g, '.');
  const cal = t.match(/([\d.]+)\s*(k?cal|calories?)\b/);
  if (cal) return Math.round(parseFloat(cal[1]!));
  const kj = t.match(/([\d.]+)\s*kj\b/);
  if (kj) return Math.round(parseFloat(kj[1]!) * 0.239006);
  const bare = t.match(/^([\d.]+)\s*$/);
  if (bare) return Math.round(parseFloat(bare[1]!));
  return null;
}

function parseMassGrams(s: string): number | null {
  const t = s.replace(/,/g, '.');
  const g = t.match(/([\d.]+)\s*(g|gram|grams)\b/i);
  if (g) return Math.round(parseFloat(g[1]!));
  const mg = t.match(/([\d.]+)\s*mg\b/i);
  if (mg) return Math.round(parseFloat(mg[1]!) / 1000);
  const kg = t.match(/([\d.]+)\s*kg\b/i);
  if (kg) return Math.round(parseFloat(kg[1]!) * 1000);
  return null;
}

function pickNumber(n: unknown): number | null {
  if (typeof n === 'number' && Number.isFinite(n)) return n;
  if (typeof n === 'string') {
    const x = parseFloat(n.replace(/,/g, '.'));
    return Number.isFinite(x) ? x : null;
  }
  return null;
}

function parseNutritionObject(nut: Record<string, unknown>): Partial<RecipeDetailMeta> {
  const out: Partial<RecipeDetailMeta> = {};
  const calRaw =
    nut.calories ??
    nut.calorie ??
    nut.energy ??
    nut['calories'] ??
    nut['servingCalories'];
  if (typeof calRaw === 'string') {
    out.calories = parseEnergyCalories(calRaw);
  } else {
    const n = pickNumber(calRaw);
    if (n !== null) out.calories = Math.round(n);
  }
  const p = nut.proteinContent ?? nut.protein;
  if (typeof p === 'string') out.proteinG = parseMassGrams(p);
  else {
    const n = pickNumber(p);
    if (n !== null) out.proteinG = Math.round(n);
  }
  const c = nut.carbohydrateContent ?? nut.carbohydrate ?? nut.carbs;
  if (typeof c === 'string') out.carbsG = parseMassGrams(c);
  else {
    const n = pickNumber(c);
    if (n !== null) out.carbsG = Math.round(n);
  }
  const f = nut.fatContent ?? nut.fat;
  if (typeof f === 'string') out.fatG = parseMassGrams(f);
  else {
    const n = pickNumber(f);
    if (n !== null) out.fatG = Math.round(n);
  }
  return out;
}

function parseNutritionField(nut: unknown): Partial<RecipeDetailMeta> {
  if (!nut) return {};
  if (typeof nut === 'string') {
    const t = nut.toLowerCase();
    const out: Partial<RecipeDetailMeta> = {};
    const cal = parseEnergyCalories(nut);
    if (cal !== null) out.calories = cal;
    const p = t.match(/([\d.]+)\s*g?\s*(?:of\s+)?protein/i);
    if (p) out.proteinG = Math.round(parseFloat(p[1]!));
    const carb = t.match(/([\d.]+)\s*g?\s*(?:of\s+)?(?:carb|carbohydrate)/i);
    if (carb) out.carbsG = Math.round(parseFloat(carb[1]!));
    const fat = t.match(/([\d.]+)\s*g?\s*(?:of\s+)?fat/i);
    if (fat) out.fatG = Math.round(parseFloat(fat[1]!));
    return out;
  }
  if (typeof nut === 'object') return parseNutritionObject(nut as Record<string, unknown>);
  return {};
}

function parseAggregateRating(ar: unknown): { value: number | null; count: number | null } {
  if (!ar || typeof ar !== 'object') return { value: null, count: null };
  const o = ar as Record<string, unknown>;
  let value = pickNumber(o.ratingValue ?? o.rating);
  if (value !== null) {
    if (value > 5 && value <= 10) {
      value = value / 2;
    } else if (value > 10 && value <= 100) {
      value = value / 20;
    }
    if (value > 5) value = 5;
    if (value < 0) value = 0;
  }
  const count = pickNumber(o.reviewCount ?? o.ratingCount);
  return {
    value,
    count: count !== null ? Math.round(count) : null,
  };
}

function collectRecipeLikeObjects(node: unknown, acc: Record<string, unknown>[]): void {
  if (node === null || node === undefined) return;
  if (Array.isArray(node)) {
    for (const x of node) collectRecipeLikeObjects(x, acc);
    return;
  }
  if (typeof node !== 'object') return;
  const o = node as Record<string, unknown>;
  const typ = o['@type'];
  const types = Array.isArray(typ) ? typ : typ !== undefined && typ !== null ? [typ] : [];
  const isRecipe = types.some((t) => String(t).toLowerCase() === 'recipe');
  if (isRecipe) {
    acc.push(o);
  }
  if (Array.isArray(o['@graph'])) {
    collectRecipeLikeObjects(o['@graph'], acc);
  }
  for (const k of Object.keys(o)) {
    if (k === '@context' || k === '@type') continue;
    const v = o[k];
    if (v && typeof v === 'object') collectRecipeLikeObjects(v, acc);
  }
}

function cleanIngredientLine(s: string): string {
  return s
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[\s•\-\*·]+/, '')
    .slice(0, 120);
}

function stripTags(s: string): string {
  return s
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function mergeUniqueIngredientLists(
  primary: string[],
  secondary: string[],
  max: number
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const push = (raw: string) => {
    const t = cleanIngredientLine(stripTags(raw));
    if (t.length < 3 || t.length > 200) return;
    const k = t.toLowerCase();
    if (seen.has(k)) return;
    seen.add(k);
    out.push(t);
  };
  for (const s of primary) push(s);
  for (const s of secondary) {
    if (out.length >= max) break;
    push(s);
  }
  return out;
}

/**
 * Microdata / common recipe-plugin markup when JSON-LD is missing.
 */
function extractIngredientsFromHtml(html: string): string[] {
  const slice = html.length > MAX_HTML_CHARS ? html.slice(0, MAX_HTML_CHARS) : html;
  const out: string[] = [];
  const seen = new Set<string>();
  const push = (raw: string) => {
    const t = cleanIngredientLine(stripTags(raw));
    if (t.length < 3 || t.length > 200) return;
    const k = t.toLowerCase();
    if (seen.has(k)) return;
    seen.add(k);
    out.push(t);
    if (out.length >= 48) return;
  };

  const reItemprop = /<([a-z][a-z0-9]*)[^>]*\bitemprop\s*=\s*["']recipeIngredient["'][^>]*>([\s\S]*?)<\/\1>/gi;
  let m: RegExpExecArray | null;
  while ((m = reItemprop.exec(slice)) !== null) {
    push(m[2]!);
    if (out.length >= 48) return out;
  }

  const reWprm =
    /<(?:span|li|div|p)[^>]*\bclass\s*=\s*["'][^"']*wprm-recipe-ingredient[^"']*["'][^>]*>([\s\S]*?)<\/(?:span|li|div|p)>/gi;
  while ((m = reWprm.exec(slice)) !== null) {
    push(m[1]!);
    if (out.length >= 48) return out;
  }

  const reIngredientName =
    /class=["'][^"']*(?:ingredient-name|ingredients__name)[^"']*["'][^>]*>([^<]+)</gi;
  while ((m = reIngredientName.exec(slice)) !== null) {
    push(m[1]!);
    if (out.length >= 48) return out;
  }

  return out;
}

function ingredientsFromRecipeObject(r: Record<string, unknown>): string[] {
  const raw = r.recipeIngredient;
  if (typeof raw === 'string') {
    const one = cleanIngredientLine(raw);
    return one.length >= 2 ? [one] : [];
  }
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const x of raw) {
    if (typeof x === 'string') {
      const t = cleanIngredientLine(x);
      if (t.length >= 2) out.push(t);
    }
  }
  return out;
}

function mergeRecipeJsonLd(html: string): Partial<RecipeDetailMeta> {
  const slice = html.length > MAX_HTML_CHARS ? html.slice(0, MAX_HTML_CHARS) : html;
  const re =
    /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  const recipes: Record<string, unknown>[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(slice)) !== null) {
    const raw = m[1].trim();
    if (!raw) continue;
    try {
      const parsed = JSON.parse(raw) as unknown;
      collectRecipeLikeObjects(parsed, recipes);
    } catch {
      /* ignore malformed JSON-LD */
    }
  }
  const merged: Partial<RecipeDetailMeta> = {};
  const mergedIngredients: string[] = [];
  const seenIng = new Set<string>();
  for (const r of recipes) {
    const ar = r.aggregateRating ?? r.aggregate_rating;
    const { value, count } = parseAggregateRating(ar);
    if (value !== null && merged.ratingValue === undefined) {
      merged.ratingValue = value;
      merged.ratingCount = count ?? undefined;
    }
    const nut = parseNutritionField(r.nutrition ?? r.recipeNutrition ?? r.nutritionInformation);
    if (nut.calories !== undefined && merged.calories === undefined) merged.calories = nut.calories;
    if (nut.proteinG !== undefined && merged.proteinG === undefined) merged.proteinG = nut.proteinG;
    if (nut.carbsG !== undefined && merged.carbsG === undefined) merged.carbsG = nut.carbsG;
    if (nut.fatG !== undefined && merged.fatG === undefined) merged.fatG = nut.fatG;
    for (const line of ingredientsFromRecipeObject(r)) {
      const k = line.toLowerCase();
      if (seenIng.has(k)) continue;
      seenIng.add(k);
      mergedIngredients.push(line);
      if (mergedIngredients.length >= 48) break;
    }
    if (mergedIngredients.length >= 48) break;
  }
  if (mergedIngredients.length > 0) {
    merged.ingredients = mergedIngredients;
  }
  return merged;
}

/**
 * Fetches a recipe URL and extracts Open Graph fields plus Recipe JSON-LD when present.
 */
export async function fetchRecipeDetailMeta(pageUrl: string): Promise<RecipeDetailMeta> {
  const trimmed = pageUrl.trim();
  const empty: RecipeDetailMeta = {
    url: trimmed,
    status: null,
    title: null,
    description: null,
    imageUrl: null,
    siteName: null,
    ratingValue: null,
    ratingCount: null,
    calories: null,
    proteinG: null,
    carbsG: null,
    fatG: null,
    ingredients: [],
  };
  if (!/^https:\/\//i.test(trimmed)) return empty;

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
    if (!res.ok) return { ...empty, url: trimmed, status: res.status };
    const text = await res.text();
    const html = text.length > MAX_HTML_CHARS ? text.slice(0, MAX_HTML_CHARS) : text;

    const title =
      extractMetaProperty(html, 'og:title') ??
      extractMetaName(html, 'twitter:title') ??
      null;
    const description =
      extractMetaProperty(html, 'og:description') ??
      extractMetaName(html, 'description') ??
      extractMetaName(html, 'twitter:description') ??
      null;
    const siteName =
      extractMetaProperty(html, 'og:site_name') ?? extractMetaName(html, 'application-name');

    const imageCandidates = getOrderedRecipeImageUrls(html, trimmed);
    primeRecipePageImageUrls(trimmed, imageCandidates);
    const firstImg = imageCandidates[0];
    const imageUrl =
      firstImg && absolutize(firstImg, trimmed) && isSafeHttpUrl(absolutize(firstImg, trimmed))
        ? absolutize(firstImg, trimmed)
        : null;

    const ld = mergeRecipeJsonLd(html);
    const htmlIngredients = extractIngredientsFromHtml(html);
    const ingredients = mergeUniqueIngredientLists(
      Array.isArray(ld.ingredients) ? ld.ingredients : [],
      htmlIngredients,
      48
    );

    return {
      url: trimmed,
      status: res.status,
      title: title?.trim() || null,
      description: description?.trim() || null,
      imageUrl,
      siteName: siteName?.trim() || null,
      ratingValue: ld.ratingValue ?? null,
      ratingCount: ld.ratingCount ?? null,
      calories: ld.calories ?? null,
      proteinG: ld.proteinG ?? null,
      carbsG: ld.carbsG ?? null,
      fatG: ld.fatG ?? null,
      ingredients,
    };
  } catch {
    return { ...empty, url: trimmed };
  } finally {
    clearTimeout(timer);
  }
}

export function displayHostname(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}
