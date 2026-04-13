/**
 * ChefCam API — OpenAI proxy + recipe URL scraping + JSON user data.
 *
 * Env:
 *   OPENAI_API_KEY        — required for /api/scan, /api/recipes, OpenAI proxy routes
 *   PORT                  — default 8787
 *   CHEFCAM_PROXY_SECRET  — optional; if set, require Authorization: Bearer <secret>
 *   DATA_PATH             — optional path to chefcam-users.json
 */

require('dotenv').config();

const express = require('express');
const cors = require('cors');
const morgan = require('morgan');
const { scanFridgeImages } = require('./scanHandler');
const userDataRoutes = require('./userDataRoutes');
const { handleRecipeResolve } = require('./recipeResolve');
const { handleRecipesPost } = require('./recipesHandler');
const { handleScanPost } = require('./scanApi');
const { resolveRecipeArticleUrl } = require('./recipeUrlScrape');

const PORT = Number(process.env.PORT) || 8787;

const app = express();
app.use(cors({ origin: true }));
app.use(express.json({ limit: '22mb' }));
app.use(morgan(':method :url :status :res[content-length] - :response-time ms'));

function requireProxySecret(req, res, next) {
  const want = process.env.CHEFCAM_PROXY_SECRET;
  if (!want || !String(want).trim()) {
    return next();
  }
  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  if (token !== String(want).trim()) {
    return res.status(401).json({ error: 'Invalid or missing Authorization Bearer token' });
  }
  next();
}

app.get('/health', (_req, res) => {
  res.json({ ok: true, service: 'chefcam-api' });
});

/** Fridge vision — primary path (also accepts raw base64 per image). */
app.post('/api/scan', requireProxySecret, (req, res) => {
  void handleScanPost(req, res);
});

/** Backward-compatible alias. */
app.post('/api/openai/vision-scan', requireProxySecret, async (req, res) => {
  try {
    const images = req.body?.images;
    if (!Array.isArray(images) || images.length === 0) {
      return res.status(400).json({ error: 'Body must include images: string[] (data URLs)' });
    }
    if (images.length > 3) {
      return res.status(400).json({ error: 'At most 3 images per scan' });
    }
    for (let i = 0; i < images.length; i++) {
      const im = images[i];
      if (typeof im !== 'string' || !im.startsWith('data:image/')) {
        return res.status(400).json({ error: `images[${i}] must be a data:image/...;base64,... URL` });
      }
    }
    const ingredients = await scanFridgeImages(images);
    res.json({ ingredients });
  } catch (err) {
    console.error('[api/openai/vision-scan]', err);
    res.status(500).json({
      error: typeof err?.message === 'string' ? err.message : 'Scan failed',
    });
  }
});

/** Recipe list generation (gpt-4o + product prompt). */
app.post('/api/recipes', requireProxySecret, (req, res) => {
  void handleRecipesPost(req, res);
});

/** Resolve a direct recipe article URL (CSE optional + DDG HTML); no Google SERP. */
app.get('/api/recipe-url', requireProxySecret, async (req, res) => {
  const recipe = typeof req.query.recipe === 'string' ? req.query.recipe.trim() : '';
  const website = typeof req.query.website === 'string' ? req.query.website.trim() : '';
  if (!recipe) {
    return res.status(400).json({ error: 'Query parameter "recipe" is required' });
  }
  if (!website) {
    return res.status(400).json({ error: 'Query parameter "website" is required' });
  }
  try {
    const out = await resolveRecipeArticleUrl(recipe, website);
    res.json(out);
  } catch (e) {
    console.error('[GET /api/recipe-url]', e);
    res.json({ url: '', fallback: true });
  }
});

async function forwardOpenAi(subpath, req, res) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey || !String(apiKey).trim()) {
    return res.status(500).json({ error: 'Server missing OPENAI_API_KEY' });
  }
  const target = `https://api.openai.com${subpath}`;
  try {
    const r = await fetch(target, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey.trim()}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(req.body ?? {}),
    });
    const text = await r.text();
    const ct = r.headers.get('content-type') || 'application/json';
    res.status(r.status).set('Content-Type', ct).send(text);
  } catch (e) {
    console.error('[openai proxy]', subpath, e);
    res.status(502).json({ error: 'Upstream OpenAI request failed' });
  }
}

app.post('/api/openai/v1/chat/completions', requireProxySecret, (req, res) => {
  void forwardOpenAi('/v1/chat/completions', req, res);
});

app.post('/api/openai/v1/responses', requireProxySecret, (req, res) => {
  void forwardOpenAi('/v1/responses', req, res);
});

/** HEAD/GET probe for recipe article URLs (allowed publishers only). */
app.post('/api/recipes/resolve', requireProxySecret, (req, res) => {
  void handleRecipeResolve(req, res);
});

/** User persistence: POST /api/scan/save, GET /api/scans/:userId, profile, calories, favorites */
app.use('/api', requireProxySecret, userDataRoutes);

app.use((_req, res) => {
  res.status(404).json({ error: 'Not found' });
});

app.listen(PORT, () => {
  console.log(`ChefCam API listening on http://0.0.0.0:${PORT}`);
  if (!process.env.OPENAI_API_KEY) {
    console.warn('[ChefCam API] OPENAI_API_KEY is not set.');
  }
  if (process.env.CHEFCAM_PROXY_SECRET) {
    console.log('[ChefCam API] CHEFCAM_PROXY_SECRET is enabled (Bearer required).');
  } else {
    console.warn('[ChefCam API] CHEFCAM_PROXY_SECRET is not set — protect this URL in production.');
  }
});
