// A small fixed-window rate limiter. Pure: the caller supplies the clock. State lives in the process, so on a host that runs several
// server instances each one counts separately (a limit of 10 can become 10 per instance). It stops loops and casual abuse; put a
// shared store in front of it if the limits must be exact.
export interface RateWindow { count: number; resetAt: number }
export type RateStore = Map<string, RateWindow>;

export interface RateResult { allowed: boolean; remaining: number; retryAfterSeconds: number }

/** Counts one request for `key`. Allowed while the count in the current window is within `limit`. */
export function hit(store: RateStore, key: string, limit: number, windowMs: number, now: number): RateResult {
  let entry = store.get(key);
  if (!entry || now >= entry.resetAt) { entry = { count: 0, resetAt: now + windowMs }; store.set(key, entry); }
  entry.count++;
  if (store.size > 5000) for (const [name, row] of store) if (now >= row.resetAt) store.delete(name);
  return { allowed: entry.count <= limit, remaining: Math.max(0, limit - entry.count), retryAfterSeconds: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)) };
}

/** The caller's address from the proxy headers, or a shared bucket when there is none (so a missing header never means no limit). */
export function clientKey(headers: { get(name: string): string | null }): string {
  const forwarded = headers.get('x-forwarded-for')?.split(',')[0]?.trim() || headers.get('x-real-ip')?.trim();
  return (forwarded && forwarded.length <= 64 ? forwarded : 'unknown');
}
