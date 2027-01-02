import { ProError } from '../core/entitlements';
import { clientKey, hit, rateResult, type RateResult, type RateStore } from '../core/rate-limit';
import { prisma } from './prisma';

// Windows live in the "RateLimitWindow" table (prisma/pro-console.sql), so all server instances share one count. Until that SQL is
// applied, or while the database cannot be reached, each instance counts in its own memory instead, as before.
const stores = new Map<string, RateStore>();
const RETRY_MS = 5 * 60_000;
let sharedDownSince = 0;

function localHit(name: string, key: string, limit: number, windowMs: number, now: number) {
  let store = stores.get(name);
  if (!store) { store = new Map(); stores.set(name, store); }
  return hit(store, key, limit, windowMs, now);
}

/** One atomic upsert: starts a new window when the old one has ended, otherwise adds one. Null when the table cannot be used. */
async function sharedHit(name: string, key: string, limit: number, windowMs: number, now: number): Promise<RateResult | null> {
  if (Date.now() - sharedDownSince < RETRY_MS) return null;
  try {
    const rows = await prisma.$queryRaw<{ count: number | bigint; resetAt: number | bigint }[]>`
      INSERT INTO "RateLimitWindow" ("name", "key", "count", "resetAt") VALUES (${name}, ${key}, 1, ${now + windowMs})
      ON CONFLICT ("name", "key") DO UPDATE SET
        "count" = CASE WHEN "RateLimitWindow"."resetAt" <= ${now} THEN 1 ELSE "RateLimitWindow"."count" + 1 END,
        "resetAt" = CASE WHEN "RateLimitWindow"."resetAt" <= ${now} THEN EXCLUDED."resetAt" ELSE "RateLimitWindow"."resetAt" END
      RETURNING "count", "resetAt"`;
    const row = rows[0];
    if (!row) return null;
    // About one request in a hundred clears windows that ended over an hour ago, so the table stays small.
    if (Math.random() < 0.01) prisma.$executeRaw`DELETE FROM "RateLimitWindow" WHERE "resetAt" < ${now - 60 * 60_000}`.catch(() => {});
    return rateResult(Number(row.count), Number(row.resetAt), limit, now);
  } catch (error) {
    if (!sharedDownSince) console.warn('[Rate limit] Shared counts unavailable, counting per server for now. Apply prisma/pro-console.sql.', error instanceof Error ? error.message : error);
    sharedDownSince = Date.now();
    return null;
  }
}

/** Throws 429 RATE_LIMITED when this caller has made more than `limit` requests to `name` within `windowMs`. */
export async function enforceRateLimit(request: Request, name: string, limit: number, windowMs: number, now = Date.now()) {
  const key = clientKey(request.headers);
  const result = (await sharedHit(name, key, limit, windowMs, now)) ?? localHit(name, key, limit, windowMs, now);
  if (!result.allowed) throw new ProError(429, 'RATE_LIMITED', `Too many requests. Try again in ${result.retryAfterSeconds} seconds.`);
}
