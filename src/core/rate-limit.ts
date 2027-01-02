// A small fixed-window rate limiter. Pure: the caller supplies the clock. The server keeps the windows in Postgres so every
// server instance shares one count (src/lib/rate-limit.ts); this in-process store is its fallback while the table is missing.
export interface RateWindow { count: number; resetAt: number }
export type RateStore = Map<string, RateWindow>;

export interface RateResult { allowed: boolean; remaining: number; retryAfterSeconds: number }

/** The answer for a window that now holds `count` requests and ends at `resetAt`. */
export function rateResult(count: number, resetAt: number, limit: number, now: number): RateResult {
  return { allowed: count <= limit, remaining: Math.max(0, limit - count), retryAfterSeconds: Math.max(1, Math.ceil((resetAt - now) / 1000)) };
}

/** Counts one request for `key`. Allowed while the count in the current window is within `limit`. */
export function hit(store: RateStore, key: string, limit: number, windowMs: number, now: number): RateResult {
  let entry = store.get(key);
  if (!entry || now >= entry.resetAt) { entry = { count: 0, resetAt: now + windowMs }; store.set(key, entry); }
  entry.count++;
  if (store.size > 5000) for (const [name, row] of store) if (now >= row.resetAt) store.delete(name);
  return rateResult(entry.count, entry.resetAt, limit, now);
}

/** The caller's address from the proxy headers, or a shared bucket when there is none (so a missing header never means no limit). */
export function clientKey(headers: { get(name: string): string | null }): string {
  const forwarded = headers.get('x-forwarded-for')?.split(',')[0]?.trim() || headers.get('x-real-ip')?.trim();
  return (forwarded && forwarded.length <= 64 ? forwarded : 'unknown');
}
