# ChefCam API (Express)

Node.js server for **ChefCam AI**: OpenAI runs here only (`OPENAI_API_KEY` in `.env`). The Expo app uses `EXPO_PUBLIC_CHEFCAM_API_URL` and must not ship an OpenAI key.

## Endpoints

| Method | Path | Purpose |
|--------|------|--------|
| GET | `/health` | Health check (no auth) |
| POST | `/api/scan` | Fridge images (`images[]` as `data:image/...` URLs or raw base64) → `gpt-4o` vision → `{ ingredients }` |
| POST | `/api/openai/vision-scan` | Same as `/api/scan` but requires `data:image/...` URLs only (legacy) |
| POST | `/api/recipes` | Body `{ ingredients: [{ name, emoji? }] }` → `gpt-4o` → JSON array; uses model `url` when present, otherwise **Google web search** fallback from name + website |
| GET | `/api/recipe-url?recipe=&website=` | Fetches the publisher search page, scrapes the first plausible recipe article URL (cheerio); on failure returns a fallback search URL |
| POST | `/api/openai/v1/chat/completions` | Forwards JSON to OpenAI Chat Completions (typed ingredients, etc.) |
| POST | `/api/openai/v1/responses` | Forwards JSON to OpenAI Responses API |
| POST | `/api/recipes/resolve` | Body `{ url }` — HEAD/GET probe for an allowlisted recipe URL |

### User data (JSON file)

| Method | Path | Purpose |
|--------|------|--------|
| POST | `/api/scan/save` | Save a completed scan (ingredients, catalog/web recipes, streak) |
| GET | `/api/scans/:userId` | List scans (newest first) |
| POST | `/api/calories/log` | Log calories for a day |
| GET | `/api/calories/:userId?dateKey=` | Today’s totals + history |
| POST | `/api/profile` | Profile + pantry staple ids |
| GET | `/api/profile/:userId` | Read profile + streak + pantry |
| POST | `/api/favorites` | Add/remove a saved recipe |
| GET | `/api/favorites/:userId` | List favorites |

Set **`DATA_PATH`** to a path on a **persistent disk** (Render disk / Railway volume) so `chefcam-users.json` survives deploys. Default: `server/data/chefcam-users.json`.

When **`CHEFCAM_PROXY_SECRET`** is set, all routes under `/api` require:

`Authorization: Bearer <CHEFCAM_PROXY_SECRET>`

`/health` is never authenticated.

## Local run

```bash
cd server
cp .env.example .env
# Set OPENAI_API_KEY and optionally CHEFCAM_PROXY_SECRET
npm install
npm start
```

Default listen: `http://0.0.0.0:8787`.

In the Expo app `.env`, point `EXPO_PUBLIC_CHEFCAM_API_URL` at your machine (e.g. `http://192.168.1.x:8787`) so a physical device can reach the API.

## One-click deploy

### Render

Use the repo root **`render.yaml`** (service `rootDir: server`) or create a **Web Service** manually:

1. **Root directory:** `server` (or `chefcam-ai/server` in a monorepo).
2. **Build command:** `npm install`
3. **Start command:** `npm start`
4. **Environment:** `OPENAI_API_KEY`; optional `CHEFCAM_PROXY_SECRET` (same value as app `EXPO_PUBLIC_CHEFCAM_PROXY_SECRET`); optional `DATA_PATH` on a mounted disk.

### Railway

1. New project → **Deploy from GitHub**.
2. Set **Root Directory** to `server` (path to this folder in your repo).
3. Add variable **`OPENAI_API_KEY`**. Optionally add **`CHEFCAM_PROXY_SECRET`** and attach a **volume**; set **`DATA_PATH`** to a file on that volume (e.g. `/data/chefcam-users.json`).

This directory includes **`railway.toml`** with `startCommand: npm start`.

## App configuration

```env
EXPO_PUBLIC_CHEFCAM_API_URL=https://your-service.onrender.com
EXPO_PUBLIC_CHEFCAM_PROXY_SECRET=same-as-server-CHEFCAM_PROXY_SECRET
```

Do **not** set `EXPO_PUBLIC_OPENAI_API_KEY` in production. The app uses a **device user id** (generated on first launch) for `userId` on save/profile/calories endpoints.

Optional: **`EXPO_PUBLIC_ANTHROPIC_API_KEY`** in the app still enables a Claude-only fridge vision fallback without this server.
