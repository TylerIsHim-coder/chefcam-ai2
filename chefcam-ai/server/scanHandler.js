/**
 * Fridge vision scan — same prompts and model as the app’s aiScan (gpt-4o).
 * Runs only on the server; OPENAI_API_KEY stays server-side.
 */

const OPENAI_VISION_MODEL = 'gpt-4o';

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

function firstFoodEmoji(s) {
  const m = s.match(/\p{Extended_Pictographic}/u);
  return m ? m[0] : '🍽️';
}

function normalizeIngredientEntry(x) {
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
    const o = x;
    const name = typeof o.name === 'string' ? o.name.trim().toLowerCase() : '';
    if (!name) return null;
    const rawEmoji = typeof o.emoji === 'string' ? o.emoji.trim() : '';
    const emoji = rawEmoji ? firstFoodEmoji(rawEmoji) : '🍽️';
    return { emoji, name };
  }
  return null;
}

function dedupeIngredients(items) {
  const seen = new Set();
  const out = [];
  for (const it of items) {
    const key = it.name.trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push({ emoji: it.emoji, name: key });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

function parseVisionIngredientsPayload(parsed) {
  let arr = [];
  if (Array.isArray(parsed)) {
    arr = parsed;
  } else if (parsed && typeof parsed === 'object') {
    const ing = parsed.ingredients;
    if (Array.isArray(ing)) arr = ing;
  }
  const out = [];
  for (const x of arr) {
    const n = normalizeIngredientEntry(x);
    if (n) out.push(n);
  }
  return out;
}

function extractJsonSlice(raw) {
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

function parseOpenAiIngredientsResponse(raw) {
  let parsed;
  try {
    parsed = JSON.parse(extractJsonSlice(raw));
  } catch {
    throw new Error('Could not parse ingredient list from the vision model.');
  }
  const items = parseVisionIngredientsPayload(parsed);
  const okTopArray = Array.isArray(parsed);
  const okObjectWithIngredients =
    parsed !== null &&
    typeof parsed === 'object' &&
    !Array.isArray(parsed) &&
    Array.isArray(parsed.ingredients);
  if (!okTopArray && !okObjectWithIngredients) {
    throw new Error('Vision model returned an unexpected JSON shape.');
  }
  return items;
}

function fridgePromptText(imageCount) {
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

/**
 * @param {string[]} dataUrls - data:image/jpeg;base64,... URLs
 * @returns {Promise<{ emoji: string; name: string }[]>}
 */
async function scanFridgeImages(dataUrls) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey || !apiKey.trim()) {
    throw new Error('Server is missing OPENAI_API_KEY.');
  }

  const frames = dataUrls.slice(0, 3);
  const userText =
    frames.length === 1
      ? 'This image is a single 1024×1024 JPEG photo taken inside a refrigerator (client-resized). Follow the system instructions exactly.'
      : `These ${frames.length} images are 1024×1024 JPEGs of the same refrigerator from different angles (client-resized). Merge duplicates across photos. Follow the system instructions exactly.`;

  const userContent = [
    { type: 'text', text: userText },
    ...frames.map((url) => ({
      type: 'image_url',
      image_url: { url, detail: 'high' },
    })),
  ];

  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey.trim()}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: OPENAI_VISION_MODEL,
      temperature: 0.2,
      max_tokens: 4096,
      messages: [
        { role: 'system', content: OPENAI_SYSTEM_PROMPT },
        { role: 'user', content: userContent },
      ],
    }),
  });

  const bodyText = await res.text();
  let data;
  try {
    data = JSON.parse(bodyText);
  } catch {
    throw new Error('OpenAI returned non-JSON.');
  }

  if (!res.ok) {
    throw new Error(`OpenAI request failed (${res.status}). ${bodyText.slice(0, 280)}`.trim());
  }

  const raw = data?.choices?.[0]?.message?.content;
  if (typeof raw !== 'string' || raw.length === 0) {
    throw new Error('OpenAI returned an empty message.');
  }

  const items = parseOpenAiIngredientsResponse(raw);
  return dedupeIngredients(items);
}

module.exports = { scanFridgeImages };
