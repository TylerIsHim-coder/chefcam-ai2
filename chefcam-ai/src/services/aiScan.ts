/**
 * Fridge vision: one or more 1024×1024 JPEGs (angles) are sent to a vision model.
 *
 * Order: ChefCam API (EXPO_PUBLIC_CHEFCAM_API_URL) → direct OpenAI (EXPO_PUBLIC_OPENAI_API_KEY)
 * → Anthropic (EXPO_PUBLIC_ANTHROPIC_API_KEY).
 */

import * as FileSystem from 'expo-file-system/legacy';

import { compressFridgePhotoTo1024Square } from '../lib/fridgePhoto1024';
import type { FridgeIngredient } from '../types/fridgeIngredient';
import { startPeriodicConsoleLog } from '../utils/scanHeartbeat';
import { yieldToMain } from '../utils/yieldToMain';
import {
  chefcamBackendConfigured,
  chefcamOpenAiPost,
  chefcamPostJson,
  openAiClientKey,
} from './chefcamApi';

/** Fridge vision on-device / direct API. */
const OPENAI_VISION_MODEL = 'gpt-4o' as const;
/** Text-only helpers (typed ingredients); keep mini for cost. */
const OPENAI_MODEL = 'gpt-4o-mini' as const;
const OPENAI_CHAT_URL = 'https://api.openai.com/v1/chat/completions' as const;

/** Max fridge angles per vision request (cost control). */
export const MAX_FRIDGE_PHOTOS_FOR_VISION = 3;

/** Shared rules for OpenAI system + Anthropic user text (keep in sync with server/scanHandler.js). */
const FRIDGE_VISION_CORE_RULES = [
  'You are an expert refrigerator inventory analyst. List only **cookable ingredients** — raw or prepared foods someone would use in a recipe.',
  '',
  'INCLUDE: proteins (name the cut: beef tenderloin, salmon fillets, chicken thighs), vegetables, fruits, dairy, eggs, grains, legumes, tofu, identifiable foods in packaging (e.g. "cheddar cheese", "plain yogurt", "pickles" when the food inside is clear).',
  '',
  'NEVER list as ingredients: beer bottles, wine bottles, soda bottles, drink bottles, empty or generic packaging, "leftover container", condiment bottles, hot sauce bottles, pickle jars, or any **container or packaging** as the item name.',
  'If you see a bottle of hot sauce, **omit it** unless you can read or reliably infer the **actual sauce** (e.g. "sriracha", "tabasco") — then list that sauce name, not "hot sauce bottle".',
  'If you see beer, soda, or juice as a beverage, omit it unless it is a **cooking ingredient** you can name (e.g. "buttermilk", "coconut milk" for cooking).',
  'Do not list caps, labels, receipts, plastic wrap, shopping bags, or non-food objects.',
  '',
  'Scan systematically in this order (for each photo, then merge duplicates across photos):',
  '1) Main shelves top → bottom, left → right.',
  '2) Door shelves and bins top → bottom.',
  '3) Crisper / vegetable drawers.',
  '4) Deli / cheese drawers and any pull-out trays.',
  '5) Loose items on the floor of the fridge if visible.',
  '',
  'Be thorough for cookable foods in a typical full fridge (often ~15–35 line items when well stocked). Do not pad the list with packaging or drinks you are supposed to omit.',
  '',
  'List specific food types. Prefer readable product when the label is legible (e.g. "plain greek yogurt"). If the brand is unreadable, still name the food (e.g. "whole milk", "baby spinach").',
  '',
  'Do not invent items you cannot see. Do not add a generic pantry checklist. If unsure, omit rather than guess wildly.',
  'Do not merge distinct SKUs: e.g. two different yogurt flavors are two items.',
  'When several photos show the same physical item, list it once.',
  '',
  'For EACH item output one relevant food emoji (single grapheme) and a short lowercase English name.',
].join('\n');

const OPENAI_SYSTEM_PROMPT =
  'You are an expert at identifying **cookable foods** in fridge photos. ONLY list ingredients someone would cook with: proteins, vegetables, fruits, dairy, eggs, grains, legumes, tofu, and identifiable foods (not bottles/jars as objects). NEVER list: beer bottles, hot sauce bottles, pickle jars, leftover containers, condiment bottles, drink bottles, or generic packaging. For a hot sauce bottle, only include an item if you can name the actual sauce (e.g. sriracha). Omit alcoholic drinks and sodas unless they are clearly a named cooking liquid. ONLY identify what you can actually see; never hallucinate. For proteins, be specific about the cut (beef tenderloin, salmon fillets, chicken thighs). For produce, name the exact vegetable or fruit. Never use "Leftover Container" or similar — omit unidentifiable tubs. Scan shelf by shelf and door; list an item only if you are at least 80% confident it is present. Return ONLY valid JSON with this exact shape: {"ingredients":[{"emoji":"🥩","name":"salmon fillets"}]}. Use an empty ingredients array if nothing cookable is identifiable. No markdown, no other text.';

const SUPPLEMENT_PARSE_SYSTEM_PROMPT =
  'You turn a short typed grocery / ingredient list into structured items. Return ONLY valid JSON: {"ingredients":[{"emoji":"🥚","name":"eggs"}]}. List only **cookable foods** (proteins, veg, fruit, dairy, grains, etc.) — never bottles, jars, or packaging as items. Each name must be short lowercase English and as specific as the user text allows. Each emoji must be one relevant food emoji. Split comma- or newline-separated items. Deduplicate. If there are no food items, return {"ingredients":[]}.';

/** Vision-capable; Haiku keeps cost low on a paid Claude plan. */
const CLAUDE_MODEL = 'claude-3-5-haiku-20241022';

const ANTHROPIC_VERSION = '2023-06-01';

const MAX_IMAGES_PER_REQUEST = MAX_FRIDGE_PHOTOS_FOR_VISION;

const ANTHROPIC_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);

function anthropicKey(): string | undefined {
  const k = process.env.EXPO_PUBLIC_ANTHROPIC_API_KEY;
  return typeof k === 'string' && k.trim().length > 0 ? k.trim() : undefined;
}

function firstFoodEmoji(s: string): string {
  const m = s.match(/\p{Extended_Pictographic}/u);
  return m ? m[0] : '🍽️';
}

function normalizeIngredientEntry(x: unknown): FridgeIngredient | null {
  if (x == null) return null;
  if (typeof x === 'string') {
    const s = x.trim();
    if (!s) return null;
    const parts = s.split(/\s+/);
    if (parts.length >= 2 && /^\p{Extended_Pictographic}/u.test(parts[0])) {
      return {
        emoji: firstFoodEmoji(parts[0]),
        name: parts.slice(1).join(' ').toLowerCase(),
      };
    }
    return { emoji: '🍽️', name: s.toLowerCase() };
  }
  if (typeof x === 'object' && !Array.isArray(x)) {
    const o = x as { emoji?: unknown; name?: unknown };
    const name = typeof o.name === 'string' ? o.name.trim().toLowerCase() : '';
    if (!name) return null;
    const rawEmoji = typeof o.emoji === 'string' ? o.emoji.trim() : '';
    const emoji = rawEmoji ? firstFoodEmoji(rawEmoji) : '🍽️';
    return { emoji, name };
  }
  return null;
}

function dedupeIngredients(items: FridgeIngredient[]): FridgeIngredient[] {
  const seen = new Set<string>();
  const out: FridgeIngredient[] = [];
  for (const it of items) {
    const key = it.name.trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push({ emoji: it.emoji, name: key });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

/** Fridge pipeline always sends JPEG bytes as image/jpeg (after 1024² compress). */
async function readFridgeJpegDataUrl(fileUri: string): Promise<string> {
  const base64 = await FileSystem.readAsStringAsync(fileUri, {
    encoding: FileSystem.EncodingType.Base64,
  });
  return `data:image/jpeg;base64,${base64}`;
}

type OpenAiVisionContent = Array<
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string; detail?: 'low' | 'high' | 'auto' } }
>;

function parseVisionIngredientsPayload(parsed: unknown): FridgeIngredient[] {
  let arr: unknown[] = [];
  if (Array.isArray(parsed)) {
    arr = parsed;
  } else if (parsed && typeof parsed === 'object') {
    const ing = (parsed as { ingredients?: unknown }).ingredients;
    if (Array.isArray(ing)) arr = ing;
  }
  const out: FridgeIngredient[] = [];
  for (const x of arr) {
    const n = normalizeIngredientEntry(x);
    if (n) out.push(n);
  }
  return out;
}

function extractJsonSlice(raw: string): string {
  const trimmed = raw.trim();
  const fence = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence?.[1]) return fence[1].trim();
  const arrStart = trimmed.indexOf('[');
  const arrEnd = trimmed.lastIndexOf(']');
  if (arrStart >= 0 && arrEnd > arrStart) return trimmed.slice(arrStart, arrEnd + 1);
  const objStart = trimmed.indexOf('{');
  const objEnd = trimmed.lastIndexOf('}');
  if (objStart >= 0 && objEnd > objStart) return trimmed.slice(objStart, objEnd + 1);
  return trimmed;
}

function parseOpenAiIngredientsResponse(raw: string): FridgeIngredient[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(extractJsonSlice(raw)) as unknown;
  } catch {
    throw new Error('Could not parse ingredient list from the vision model.');
  }
  const items = parseVisionIngredientsPayload(parsed);
  const okTopArray = Array.isArray(parsed);
  const okObjectWithIngredients =
    parsed !== null &&
    typeof parsed === 'object' &&
    !Array.isArray(parsed) &&
    Array.isArray((parsed as { ingredients?: unknown }).ingredients);
  if (!okTopArray && !okObjectWithIngredients) {
    throw new Error('Vision model returned an unexpected JSON shape.');
  }
  return items;
}

function parseDataUrl(dataUrl: string): { mediaType: string; base64: string } {
  const m = dataUrl.match(/^data:([^;]+);base64,(.+)$/s);
  if (!m?.[1] || !m[2]) {
    throw new Error('Invalid image data for vision request.');
  }
  return { mediaType: m[1].trim().toLowerCase(), base64: m[2].replace(/\s/g, '') };
}

function fridgePromptText(imageCount: number): string {
  const scope =
    imageCount === 1
      ? 'one photograph of the inside of a refrigerator (shelves and/or door).'
      : `${imageCount} photographs of the same refrigerator from different angles (merge duplicates across images).`;
  return [
    `You are given ${scope}`,
    '',
    FRIDGE_VISION_CORE_RULES,
    '',
    'Return JSON only, with this exact top-level shape: {"ingredients":[{"emoji":"🥚","name":"eggs"}]}. Use an empty array if nothing is identifiable.',
  ].join('\n');
}

const SCAN_POST_TIMEOUT_MS = 120_000;

async function visionIngredientsViaBackend(dataUrls: string[]): Promise<FridgeIngredient[]> {
  await yieldToMain();
  console.log(
    '[ChefCam][vision-scan] POST /api/scan (serializing images JSON — may take a moment)…'
  );
  await yieldToMain();
  let res: Response;
  try {
    res = await chefcamPostJson('/api/scan', { images: dataUrls }, { timeoutMs: SCAN_POST_TIMEOUT_MS });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    const name = e instanceof Error ? e.name : 'Error';
    console.error(
      '[ChefCam][vision-scan] POST /api/scan fetch failed:',
      `${name}: ${message}`,
      e
    );
    throw new Error(`ChefCam API scan request failed (${name}: ${message})`);
  }
  const bodyText = await res.text();
  await yieldToMain();
  if (!res.ok) {
    throw new Error(
      `ChefCam API scan failed (${res.status}). ${bodyText.slice(0, 280)}`.trim()
    );
  }
  let data: { ingredients?: unknown };
  try {
    data = JSON.parse(bodyText) as { ingredients?: unknown };
  } catch {
    throw new Error('ChefCam API returned non-JSON.');
  }
  if (!Array.isArray(data.ingredients)) {
    throw new Error('ChefCam API returned an unexpected JSON shape.');
  }
  const items: FridgeIngredient[] = [];
  for (const x of data.ingredients) {
    const n = normalizeIngredientEntry(x);
    if (n) items.push(n);
  }
  return dedupeIngredients(items);
}

async function visionIngredientsOpenAi(dataUrls: string[]): Promise<FridgeIngredient[]> {
  const key = openAiClientKey();
  if (!key) {
    throw new Error(
      'Set EXPO_PUBLIC_OPENAI_API_KEY in .env and restart Metro (or use EXPO_PUBLIC_CHEFCAM_API_URL).'
    );
  }

  const frames = dataUrls.slice(0, MAX_IMAGES_PER_REQUEST);
  const userText =
    frames.length === 1
      ? 'This image is a single 1024×1024 JPEG photo taken inside a refrigerator (client-resized). Follow the system instructions exactly.'
      : `These ${frames.length} images are 1024×1024 JPEGs of the same refrigerator from different angles (client-resized). Merge duplicates across photos. Follow the system instructions exactly.`;

  const userContent: OpenAiVisionContent = [
    { type: 'text', text: userText },
    ...frames.map((url) => ({
      type: 'image_url' as const,
      image_url: { url, detail: 'high' as const },
    })),
  ];

  const payload = {
    model: OPENAI_VISION_MODEL,
    temperature: 0.2,
    max_tokens: 4096,
    messages: [
      { role: 'system' as const, content: OPENAI_SYSTEM_PROMPT },
      { role: 'user' as const, content: userContent },
    ],
  };

  await yieldToMain();
  console.log(
    '[ChefCam][vision-scan] Direct OpenAI vision request (large payload — may take a moment)…'
  );
  await yieldToMain();
  const bodyString = JSON.stringify(payload);

  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), SCAN_POST_TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(OPENAI_CHAT_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
      },
      body: bodyString,
      signal: ctrl.signal,
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    const name = e instanceof Error ? e.name : 'Error';
    console.error(
      '[ChefCam][vision-scan] Direct OpenAI fetch failed:',
      `${name}: ${message}`,
      e
    );
    throw new Error(`OpenAI vision request failed (${name}: ${message})`);
  } finally {
    clearTimeout(t);
  }

  const bodyText = await res.text();
  await yieldToMain();
  let data: {
    choices?: Array<{ message?: { content?: string | null } }>;
    model?: string;
  };
  try {
    data = JSON.parse(bodyText) as typeof data;
  } catch {
    throw new Error('OpenAI returned non-JSON.');
  }

  if (!res.ok) {
    throw new Error(
      `OpenAI request failed (${res.status}). ${bodyText.slice(0, 280)}`.trim()
    );
  }

  const raw = data?.choices?.[0]?.message?.content;
  if (typeof raw !== 'string' || raw.length === 0) {
    throw new Error('OpenAI returned an empty message.');
  }

  return parseOpenAiIngredientsResponse(raw);
}

type AnthropicContentBlock =
  | {
      type: 'image';
      source: { type: 'base64'; media_type: string; data: string };
    }
  | { type: 'text'; text: string };

async function visionIngredientsAnthropic(dataUrls: string[]): Promise<FridgeIngredient[]> {
  const key = anthropicKey();
  if (!key) {
    throw new Error(
      'Set EXPO_PUBLIC_ANTHROPIC_API_KEY in .env and restart Metro, or use EXPO_PUBLIC_OPENAI_API_KEY / EXPO_PUBLIC_CHEFCAM_API_URL for OpenAI vision.'
    );
  }

  const content: AnthropicContentBlock[] = [];
  for (const dataUrl of dataUrls.slice(0, MAX_IMAGES_PER_REQUEST)) {
    const { mediaType, base64 } = parseDataUrl(dataUrl);
    if (!ANTHROPIC_IMAGE_TYPES.has(mediaType)) {
      throw new Error(
        `This image format (${mediaType}) is not supported for Claude scans. Use JPEG/PNG from the camera, or use the ChefCam API for other formats.`
      );
    }
    content.push({
      type: 'image',
      source: { type: 'base64', media_type: mediaType, data: base64 },
    });
  }

  content.push({
    type: 'text',
    text: `${fridgePromptText(content.filter((b) => b.type === 'image').length)}\n\nReply with only a JSON object, no other text.`,
  });

  const anthropicPayload = {
    model: CLAUDE_MODEL,
    max_tokens: 4096,
    temperature: 0.15,
    messages: [{ role: 'user' as const, content }],
  };

  await yieldToMain();
  console.log('[ChefCam][vision-scan] Serializing Anthropic vision request…');
  await yieldToMain();
  const anthropicBody = JSON.stringify(anthropicPayload);

  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'x-api-key': key,
      'anthropic-version': ANTHROPIC_VERSION,
      'content-type': 'application/json',
    },
    body: anthropicBody,
  });

  const bodyText = await res.text();
  await yieldToMain();
  if (!res.ok) {
    throw new Error(
      `Anthropic request failed (${res.status}). ${bodyText.slice(0, 280)}`.trim()
    );
  }

  let data: {
    content?: Array<{ type?: string; text?: string }>;
  };
  try {
    data = JSON.parse(bodyText) as typeof data;
  } catch {
    throw new Error('Anthropic returned non-JSON.');
  }

  const parts = (data.content ?? [])
    .filter((b) => b.type === 'text' && typeof b.text === 'string')
    .map((b) => b.text as string);
  const raw = parts.join('\n').trim();
  if (!raw) {
    throw new Error('Anthropic returned an empty message.');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(extractJsonSlice(raw)) as unknown;
  } catch {
    throw new Error('Could not parse ingredient list from the vision model.');
  }
  return parseVisionIngredientsPayload(parsed);
}

async function visionIngredientsFromFrames(dataUrls: string[]): Promise<FridgeIngredient[]> {
  if (chefcamBackendConfigured()) {
    return visionIngredientsViaBackend(dataUrls);
  }
  if (openAiClientKey()) {
    return visionIngredientsOpenAi(dataUrls);
  }
  if (anthropicKey()) {
    return visionIngredientsAnthropic(dataUrls);
  }
  throw new Error(
    'Set EXPO_PUBLIC_CHEFCAM_API_URL, or EXPO_PUBLIC_OPENAI_API_KEY, or EXPO_PUBLIC_ANTHROPIC_API_KEY in .env and restart Metro.'
  );
}

/**
 * Analyze one or more fridge photos. Each file is re-compressed to 1024×1024 JPEG
 * here before encoding so API input is always bounded (even if callers skip compress).
 */
export async function analyzeFridgeImages(imageUris: string[]): Promise<FridgeIngredient[]> {
  const inputs = imageUris
    .filter((u) => typeof u === 'string' && u.length > 0)
    .slice(0, MAX_FRIDGE_PHOTOS_FOR_VISION);
  if (inputs.length === 0) {
    throw new Error('Add at least one fridge photo.');
  }

  const stopHb = startPeriodicConsoleLog('fridge-vision-scan', 5000);
  const prepared: string[] = [];
  try {
    await yieldToMain();
    for (const uri of inputs) {
      prepared.push(await compressFridgePhotoTo1024Square(uri));
      await yieldToMain();
    }

    const dataUrls: string[] = [];
    for (const p of prepared) {
      dataUrls.push(await readFridgeJpegDataUrl(p));
      await yieldToMain();
    }

    const raw = await visionIngredientsFromFrames(dataUrls);
    return dedupeIngredients(raw);
  } finally {
    stopHb();
    for (let i = 0; i < prepared.length; i++) {
      if (prepared[i] !== inputs[i]) {
        await FileSystem.deleteAsync(prepared[i], { idempotent: true });
      }
    }
  }
}

/** Single-image convenience wrapper. */
export async function analyzeFridgeImage(imageUri: string): Promise<FridgeIngredient[]> {
  return analyzeFridgeImages([imageUri]);
}

/**
 * Uses gpt-4o-mini (text only) to parse user-typed ingredient text into the same { emoji, name } shape as vision scans.
 */
export async function parseIngredientSupplementText(text: string): Promise<FridgeIngredient[]> {
  if (!chefcamBackendConfigured() && !openAiClientKey()) {
    throw new Error(
      'Set EXPO_PUBLIC_CHEFCAM_API_URL or EXPO_PUBLIC_OPENAI_API_KEY in .env to add typed ingredients with emojis (or use the Manual screen).'
    );
  }
  const trimmed = text.trim();
  if (!trimmed) {
    return [];
  }

  const payload = {
    model: OPENAI_MODEL,
    temperature: 0.2,
    max_tokens: 512,
    messages: [
      { role: 'system', content: SUPPLEMENT_PARSE_SYSTEM_PROMPT },
      {
        role: 'user',
        content: `User typed this ingredient list:\n\n"""${trimmed}"""`,
      },
    ],
  };

  const res = chefcamBackendConfigured()
    ? await chefcamOpenAiPost('/v1/chat/completions', payload)
    : await fetch(OPENAI_CHAT_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${openAiClientKey()!}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });

  const bodyText = await res.text();
  let data: { choices?: Array<{ message?: { content?: string | null } }> };
  try {
    data = JSON.parse(bodyText) as typeof data;
  } catch {
    throw new Error('OpenAI returned non-JSON while parsing typed ingredients.');
  }
  if (!res.ok) {
    throw new Error(
      `OpenAI parse failed (${res.status}). ${bodyText.slice(0, 240)}`.trim()
    );
  }

  const raw = data?.choices?.[0]?.message?.content;
  if (typeof raw !== 'string' || raw.length === 0) {
    throw new Error('OpenAI returned an empty message for ingredient parse.');
  }
  return dedupeIngredients(parseOpenAiIngredientsResponse(raw));
}
