import * as Linking from 'expo-linking';

/** Parse access/refresh tokens from Supabase OAuth redirect URL (hash or query). */
export function parseOAuthCallbackUrl(url: string): {
  access_token: string | null;
  refresh_token: string | null;
} {
  try {
    const parsed = Linking.parse(url);
    const fromQuery = parsed.queryParams ?? {};
    const accessQ = fromQuery.access_token;
    const refreshQ = fromQuery.refresh_token;
    const accessFromQuery =
      typeof accessQ === 'string' ? accessQ : accessQ?.[0] ?? null;
    const refreshFromQuery =
      typeof refreshQ === 'string' ? refreshQ : refreshQ?.[0] ?? null;

    if (accessFromQuery && refreshFromQuery) {
      return {
        access_token: accessFromQuery,
        refresh_token: refreshFromQuery,
      };
    }

    const hash = url.includes('#') ? url.split('#')[1] : '';
    const hashPart = hash.split('?')[0] ?? '';
    const params = new URLSearchParams(hashPart);
    const access_token = params.get('access_token');
    const refresh_token = params.get('refresh_token');
    return { access_token, refresh_token };
  } catch {
    return { access_token: null, refresh_token: null };
  }
}

/**
 * PKCE / web OAuth may return `?code=` (query) or `#...&code=` (fragment).
 * Works with non-http schemes (e.g. exp://) where URL() is unreliable.
 */
export function parseAuthCodeFromUrl(url: string): string | null {
  try {
    const parsed = Linking.parse(url);
    const raw = parsed.queryParams?.code;
    if (typeof raw === 'string' && raw.length > 0) return raw;
    if (Array.isArray(raw) && typeof raw[0] === 'string' && raw[0].length > 0) {
      return raw[0];
    }
  } catch {
    /* fall through */
  }

  const q = url.includes('?') ? url.split('?').slice(1).join('?') : '';
  const hash = url.includes('#') ? url.split('#')[1] : '';
  for (const segment of [q, hash]) {
    if (!segment) continue;
    const part = segment.split('&').find((p) => p.startsWith('code='));
    if (part) {
      try {
        return decodeURIComponent(part.slice('code='.length));
      } catch {
        return part.slice('code='.length);
      }
    }
  }
  return null;
}

export function parseOAuthErrorFromUrl(url: string): string | null {
  const hash = url.includes('#') ? url.split('#')[1] : '';
  const q = url.includes('?') ? url.split('?').slice(1).join('?') : '';
  for (const segment of [hash, q]) {
    if (!segment) continue;
    const err = segment.split('&').find((p) => p.startsWith('error_description='));
    if (err) {
      try {
        return decodeURIComponent(err.slice('error_description='.length));
      } catch {
        return err.slice('error_description='.length);
      }
    }
    const code = segment.split('&').find((p) => p.startsWith('error='));
    if (code) {
      try {
        return decodeURIComponent(code.slice('error='.length));
      } catch {
        return code.slice('error='.length);
      }
    }
  }
  return null;
}
