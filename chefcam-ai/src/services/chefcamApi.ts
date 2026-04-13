/**
 * ChefCam backend (Express API). When EXPO_PUBLIC_CHEFCAM_API_URL is set, scans and
 * related calls use the server (preferred for production).
 *
 * When the API URL is unset, EXPO_PUBLIC_OPENAI_API_KEY enables the same features
 * directly against OpenAI (local simulator / temporary fallback).
 *
 * Optional EXPO_PUBLIC_CHEFCAM_PROXY_SECRET must match server CHEFCAM_PROXY_SECRET.
 */

import { yieldToMain } from '../utils/yieldToMain';

function backendBaseUrl(): string | undefined {
  const u = process.env.EXPO_PUBLIC_CHEFCAM_API_URL;
  if (typeof u !== 'string') return undefined;
  const t = u.trim().replace(/\/$/, '');
  return t.length > 0 ? t : undefined;
}

export function chefcamBackendConfigured(): boolean {
  return backendBaseUrl() != null;
}

/** Client-side OpenAI key (Expo public env). Prefer ChefCam API in production. */
export function openAiClientKey(): string | undefined {
  const k = process.env.EXPO_PUBLIC_OPENAI_API_KEY;
  return typeof k === 'string' && k.trim().length > 0 ? k.trim() : undefined;
}

/** Fridge/recipe AI: ChefCam API and/or embedded OpenAI key. */
export function openAiRouteAvailable(): boolean {
  return chefcamBackendConfigured() || openAiClientKey() != null;
}

function proxyAuthHeaders(): Record<string, string> {
  const secret = process.env.EXPO_PUBLIC_CHEFCAM_PROXY_SECRET;
  if (typeof secret === 'string' && secret.trim().length > 0) {
    return { Authorization: `Bearer ${secret.trim()}` };
  }
  return {};
}

export async function chefcamGetJson(
  path: string,
  init?: { signal?: AbortSignal }
): Promise<Response> {
  const base = backendBaseUrl();
  if (!base) {
    throw new Error('EXPO_PUBLIC_CHEFCAM_API_URL is not set.');
  }
  const p = path.startsWith('/') ? path : `/${path}`;
  return fetch(`${base}${p}`, {
    method: 'GET',
    headers: {
      ...proxyAuthHeaders(),
    },
    signal: init?.signal,
  });
}

export async function chefcamPostJson(
  path: string,
  body: unknown,
  init?: { signal?: AbortSignal; timeoutMs?: number }
): Promise<Response> {
  const base = backendBaseUrl();
  if (!base) {
    throw new Error('EXPO_PUBLIC_CHEFCAM_API_URL is not set.');
  }
  const p = path.startsWith('/') ? path : `/${path}`;
  await yieldToMain();
  const bodyString = JSON.stringify(body);

  const ctrl = new AbortController();
  const parent = init?.signal;
  const onParentAbort = () => ctrl.abort();
  if (parent) {
    if (parent.aborted) ctrl.abort();
    else parent.addEventListener('abort', onParentAbort, { once: true });
  }
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  if (init?.timeoutMs != null && init.timeoutMs > 0) {
    timeoutId = setTimeout(() => ctrl.abort(), init.timeoutMs);
  }

  try {
    return await fetch(`${base}${p}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...proxyAuthHeaders(),
      },
      body: bodyString,
      signal: ctrl.signal,
    });
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
    if (parent) {
      parent.removeEventListener('abort', onParentAbort);
    }
  }
}

/** Forward JSON to OpenAI-compatible paths on our proxy (/api/openai/v1/...). */
export async function chefcamOpenAiPost(
  openAiPath: string,
  jsonBody: unknown,
  init?: { signal?: AbortSignal }
): Promise<Response> {
  const base = backendBaseUrl();
  if (!base) {
    throw new Error('EXPO_PUBLIC_CHEFCAM_API_URL is not set.');
  }
  const path = openAiPath.startsWith('/') ? openAiPath : `/${openAiPath}`;
  await yieldToMain();
  const bodyString = JSON.stringify(jsonBody);
  return fetch(`${base}/api/openai${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...proxyAuthHeaders(),
    },
    body: bodyString,
    signal: init?.signal,
  });
}

/** Server HEAD/GET probe for a recipe article URL (allowed publishers only). */
/**
 * Server scrapes the publisher’s search page for a recipe article URL.
 * On failure the server still returns a fallback search URL.
 */
export async function chefcamGetRecipeUrl(
  recipe: string,
  website: string,
  init?: { signal?: AbortSignal }
): Promise<{ url: string; fallback: boolean }> {
  const base = backendBaseUrl();
  if (!base) {
    throw new Error('EXPO_PUBLIC_CHEFCAM_API_URL is not set.');
  }
  const q = new URLSearchParams({
    recipe: recipe.trim(),
    website: website.trim(),
  });
  const res = await fetch(`${base}/api/recipe-url?${q.toString()}`, {
    method: 'GET',
    headers: { ...proxyAuthHeaders() },
    signal: init?.signal,
  });
  let j: { url?: string; fallback?: boolean } = {};
  try {
    j = (await res.json()) as typeof j;
  } catch {
    /* ignore */
  }
  if (!res.ok) {
    return { url: '', fallback: true };
  }
  const url = typeof j.url === 'string' && j.url.trim() ? j.url.trim() : '';
  return { url, fallback: j.fallback === true };
}

export async function chefcamResolveRecipeUrl(
  url: string,
  init?: { signal?: AbortSignal }
): Promise<{ ok: boolean; finalUrl?: string; status?: number }> {
  if (!chefcamBackendConfigured()) {
    return { ok: true, finalUrl: url };
  }
  const res = await chefcamPostJson('/api/recipes/resolve', { url }, init);
  const j = (await res.json()) as { ok?: boolean; finalUrl?: string; status?: number };
  if (!res.ok) {
    return { ok: false, status: res.status };
  }
  return { ok: j.ok === true, finalUrl: typeof j.finalUrl === 'string' ? j.finalUrl : undefined, status: j.status };
}
