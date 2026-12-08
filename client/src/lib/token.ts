// Session token fallback for embedded previews where third-party cookies are blocked.
const KEY = "cb_token";

export function setToken(token: string, remember: boolean) {
  try {
    localStorage.removeItem(KEY);
    sessionStorage.removeItem(KEY);
    (remember ? localStorage : sessionStorage).setItem(KEY, token);
  } catch {
    /* storage unavailable */
  }
}

export function getToken(): string | null {
  try {
    return localStorage.getItem(KEY) ?? sessionStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function clearToken() {
  try {
    localStorage.removeItem(KEY);
    sessionStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}

export function authHeaders(): Record<string, string> {
  const t = getToken();
  return t ? { Authorization: `Bearer ${t}` } : {};
}

export const PUBLIC_PATHS = [/^\/$/, /^\/login/, /^\/signup/, /^\/forgot-password/, /^\/reset-password/, /^\/invite\//, /^\/404/];

export function isPublicPath(path: string) {
  return PUBLIC_PATHS.some(r => r.test(path));
}

export function loginUrlFor(path: string) {
  return `/login?next=${encodeURIComponent(path)}`;
}
