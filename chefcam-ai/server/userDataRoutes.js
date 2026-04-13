/**
 * Persistent user data: scans, nutrition, profile, streak, favorites, pantry.
 * Mounted at /api (POST /api/scan/save, GET /api/scans/:userId, …).
 */

const express = require('express');
const { randomUUID } = require('crypto');
const { withDb, ensureUser, getUser, readDbSync } = require('./db');

const router = express.Router();

const MAX_SCANS = 200;
const MAX_HISTORY_KEYS = 400;

function pruneNutritionHistory(user) {
  const h = user.nutrition.history;
  const keys = Object.keys(h).sort();
  if (keys.length <= MAX_HISTORY_KEYS) return;
  const drop = keys.length - MAX_HISTORY_KEYS;
  for (let i = 0; i < drop; i++) delete h[keys[i]];
}

function rollNutritionToDateKey(user, dateKey) {
  const c = user.nutrition.current;
  if (!c.dateKey) {
    c.dateKey = dateKey;
    c.calories = c.calories ?? 0;
    c.protein = c.protein ?? 0;
    c.carbs = c.carbs ?? 0;
    c.fat = c.fat ?? 0;
    return;
  }
  if (c.dateKey !== dateKey) {
    user.nutrition.history[c.dateKey] = {
      calories: c.calories ?? 0,
      protein: c.protein ?? 0,
      carbs: c.carbs ?? 0,
      fat: c.fat ?? 0,
    };
    pruneNutritionHistory(user);
    c.dateKey = dateKey;
    c.calories = 0;
    c.protein = 0;
    c.carbs = 0;
    c.fat = 0;
  }
}

function nutritionResponse(user) {
  if (!user) {
    return {
      dateKey: '',
      calories: 0,
      protein: 0,
      carbs: 0,
      fat: 0,
      goal: 750,
      history: {},
    };
  }
  const c = user.nutrition.current;
  const hist = {};
  for (const [k, v] of Object.entries(user.nutrition.history || {})) {
    if (v && typeof v === 'object' && typeof v.calories === 'number') {
      hist[k] = { calories: v.calories };
    }
  }
  return {
    dateKey: c.dateKey || '',
    calories: c.calories ?? 0,
    protein: c.protein ?? 0,
    carbs: c.carbs ?? 0,
    fat: c.fat ?? 0,
    goal: user.profile?.calorieGoal ?? 750,
    history: hist,
  };
}

/** POST /api/scan/save — persist one completed fridge scan */
router.post('/scan/save', (req, res) => {
  const body = req.body || {};
  const userId = body.userId;
  const ingredients = body.ingredients;
  if (!userId || typeof userId !== 'string') {
    return res.status(400).json({ error: 'userId required' });
  }
  if (!Array.isArray(ingredients)) {
    return res.status(400).json({ error: 'ingredients array required' });
  }

  const scan = {
    id: typeof body.scanId === 'string' ? body.scanId : randomUUID(),
    createdAt: typeof body.createdAt === 'string' ? body.createdAt : new Date().toISOString(),
    ingredients,
    catalogRecipes: Array.isArray(body.catalogRecipes) ? body.catalogRecipes : [],
    webRecipes: Array.isArray(body.webRecipes) ? body.webRecipes : [],
  };

  const streak = body.streak;
  void withDb((db) => {
    const u = ensureUser(db, userId);
    u.scans.unshift(scan);
    if (u.scans.length > MAX_SCANS) u.scans.length = MAX_SCANS;
    if (streak && typeof streak === 'object') {
      if (typeof streak.streak === 'number') u.streak.streak = Math.max(0, streak.streak);
      if (typeof streak.lastScanDateKey === 'string') u.streak.lastScanDateKey = streak.lastScanDateKey;
    }
  })
    .then(() => res.json({ ok: true, scan }))
    .catch((e) => {
      console.error('[POST /api/scan/save]', e);
      res.status(500).json({ error: 'Failed to save scan' });
    });
});

/** GET /api/scans/:userId */
router.get('/scans/:userId', (req, res) => {
  try {
    const { userId } = req.params;
    const db = readDbSync();
    const u = getUser(db, userId);
    const scans = u?.scans
      ? [...u.scans].sort((a, b) => {
          const ta = new Date(a.createdAt || 0).getTime();
          const tb = new Date(b.createdAt || 0).getTime();
          return tb - ta;
        })
      : [];
    res.json({ scans });
  } catch (e) {
    console.error('[GET /api/scans]', e);
    res.status(500).json({ error: 'Failed to read scans' });
  }
});

/** POST /api/calories/log */
router.post('/calories/log', (req, res) => {
  const body = req.body || {};
  const userId = body.userId;
  const dateKey = typeof body.dateKey === 'string' ? body.dateKey : '';
  if (!userId || !dateKey) {
    return res.status(400).json({ error: 'userId and dateKey required' });
  }

  void withDb((db) => {
    const u = ensureUser(db, userId);
    rollNutritionToDateKey(u, dateKey);
    if (body.reset === true) {
      u.nutrition.current.calories = 0;
      u.nutrition.current.protein = 0;
      u.nutrition.current.carbs = 0;
      u.nutrition.current.fat = 0;
    } else {
      u.nutrition.current.calories += Number(body.calories) || 0;
      u.nutrition.current.protein += Number(body.protein) || 0;
      u.nutrition.current.carbs += Number(body.carbs) || 0;
      u.nutrition.current.fat += Number(body.fat) || 0;
    }
  })
    .then(() => {
      const db = readDbSync();
      const u = getUser(db, userId);
      res.json({ ok: true, ...nutritionResponse(u) });
    })
    .catch((e) => {
      console.error('[POST /api/calories/log]', e);
      res.status(500).json({ error: 'Failed to log calories' });
    });
});

/** GET /api/calories/:userId?dateKey= — rolls stored nutrition to client’s local day when needed */
router.get('/calories/:userId', (req, res) => {
  const { userId } = req.params;
  const dateKey = typeof req.query.dateKey === 'string' ? req.query.dateKey : '';
  if (!userId) {
    return res.status(400).json({ error: 'userId required' });
  }
  if (!dateKey) {
    return res.status(400).json({ error: 'dateKey query required (YYYY-MM-DD)' });
  }

  void withDb((db) => {
    const u = ensureUser(db, userId);
    rollNutritionToDateKey(u, dateKey);
  })
    .then(() => {
      const db = readDbSync();
      const u = getUser(db, userId);
      res.json(nutritionResponse(u));
    })
    .catch((e) => {
      console.error('[GET /api/calories]', e);
      res.status(500).json({ error: 'Failed to read calories' });
    });
});

/** POST /api/profile */
router.post('/profile', (req, res) => {
  const body = req.body || {};
  const userId = body.userId;
  if (!userId || typeof userId !== 'string') {
    return res.status(400).json({ error: 'userId required' });
  }

  void withDb((db) => {
    const u = ensureUser(db, userId);
    if (typeof body.displayName === 'string') u.profile.displayName = body.displayName.trim() || null;
    if (body.displayName === null) u.profile.displayName = null;
    if (typeof body.calorieGoal === 'number' && Number.isFinite(body.calorieGoal)) {
      u.profile.calorieGoal = Math.max(400, Math.min(6000, Math.round(body.calorieGoal)));
    }
    if (Array.isArray(body.pantryStapleIds)) {
      u.pantryStapleIds = body.pantryStapleIds.filter((x) => typeof x === 'string');
    }
  })
    .then(() => {
      const db = readDbSync();
      const u = getUser(db, userId);
      res.json({
        ok: true,
        profile: u.profile,
        streak: u.streak,
        pantryStapleIds: u.pantryStapleIds || [],
      });
    })
    .catch((e) => {
      console.error('[POST /api/profile]', e);
      res.status(500).json({ error: 'Failed to save profile' });
    });
});

/** GET /api/profile/:userId */
router.get('/profile/:userId', (req, res) => {
  try {
    const { userId } = req.params;
    const db = readDbSync();
    const u = getUser(db, userId);
    if (!u) {
      return res.json({
        profile: { displayName: null, calorieGoal: 750 },
        streak: { streak: 0, lastScanDateKey: '' },
        pantryStapleIds: [],
      });
    }
    res.json({
      profile: u.profile,
      streak: u.streak,
      pantryStapleIds: u.pantryStapleIds || [],
    });
  } catch (e) {
    console.error('[GET /api/profile]', e);
    res.status(500).json({ error: 'Failed to read profile' });
  }
});

function favoriteKey(r) {
  if (!r || typeof r !== 'object') return '';
  const url = typeof r.url === 'string' ? r.url : '';
  const id = typeof r.id === 'string' ? r.id : '';
  return url || id || JSON.stringify(r);
}

/** POST /api/favorites — body: { userId, recipe, action?: 'add'|'remove' } */
router.post('/favorites', (req, res) => {
  const body = req.body || {};
  const userId = body.userId;
  const recipe = body.recipe;
  const action = body.action === 'remove' ? 'remove' : 'add';
  if (!userId || !recipe || typeof recipe !== 'object') {
    return res.status(400).json({ error: 'userId and recipe object required' });
  }

  void withDb((db) => {
    const u = ensureUser(db, userId);
    if (!Array.isArray(u.favorites)) u.favorites = [];
    const key = favoriteKey(recipe);
    const idx = u.favorites.findIndex((x) => favoriteKey(x) === key);
    if (action === 'remove') {
      if (idx >= 0) u.favorites.splice(idx, 1);
    } else {
      const entry = { ...recipe, savedAt: new Date().toISOString() };
      if (idx >= 0) u.favorites[idx] = entry;
      else u.favorites.unshift(entry);
      if (u.favorites.length > 200) u.favorites.length = 200;
    }
  })
    .then(() => {
      const db = readDbSync();
      const u = getUser(db, userId);
      res.json({ ok: true, favorites: u?.favorites || [] });
    })
    .catch((e) => {
      console.error('[POST /api/favorites]', e);
      res.status(500).json({ error: 'Failed to update favorites' });
    });
});

/** GET /api/favorites/:userId */
router.get('/favorites/:userId', (req, res) => {
  try {
    const { userId } = req.params;
    const db = readDbSync();
    const u = getUser(db, userId);
    res.json({ favorites: u?.favorites || [] });
  } catch (e) {
    console.error('[GET /api/favorites]', e);
    res.status(500).json({ error: 'Failed to read favorites' });
  }
});

module.exports = router;
