import { ProError } from '../core/entitlements';
import { clientKey, hit, type RateStore } from '../core/rate-limit';

const stores = new Map<string, RateStore>();

/** Throws 429 RATE_LIMITED when this caller has made more than `limit` requests to `name` within `windowMs`. */
export function enforceRateLimit(request: Request, name: string, limit: number, windowMs: number, now = Date.now()) {
  let store = stores.get(name);
  if (!store) { store = new Map(); stores.set(name, store); }
  const result = hit(store, clientKey(request.headers), limit, windowMs, now);
  if (!result.allowed) throw new ProError(429, 'RATE_LIMITED', `Too many requests. Try again in ${result.retryAfterSeconds} seconds.`);
}
