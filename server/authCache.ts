/**
 * Tiny in-process cache for per-request auth lookups (user row + membership).
 * The database is remote (~200ms per round trip), so caching these hot reads
 * for a few seconds removes 2 sequential queries from every request.
 * Any mutation clears the whole cache, so role / profile / workspace changes
 * are visible on the very next request.
 */
const TTL_MS = 5_000;
type Entry = { at: number; value: unknown };
const store = new Map<string, Entry>();

export async function cached<T>(key: string, load: () => Promise<T>): Promise<T> {
  const hit = store.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value as T;
  const value = await load();
  store.set(key, { at: Date.now(), value });
  return value;
}

export function clearAuthCache() {
  store.clear();
}
