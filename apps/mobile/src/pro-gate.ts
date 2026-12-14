/// <reference path="./dev-flags.d.ts" />
// The only Pro code the Free app loads at start-up. It is tiny, makes no network call and imports
// no Pro screen: it reads a cached flag from this phone and decides whether to show Pro screens.
// The server is the authority; this cache only decides what to draw, and it fails closed (Free).
import { cacheIsPro, type Entitlement, type ProCacheEntry } from '../../../src/core/entitlements';

/** True only in development builds (compile-time). Release builds have this as a constant false. */
export const DEV_TOOLS: boolean = typeof __CUE_DEV_TOOLS__ !== 'undefined' && __CUE_DEV_TOOLS__;

export const proCacheKey = (userId: string) => 'cue.pro.cache.v1.' + userId;
const storage = (): Storage | undefined => { try { return typeof localStorage === 'undefined' ? undefined : localStorage; } catch { return undefined; } };

export function readProCache(userId: string | undefined, store: Pick<Storage, 'getItem'> | undefined = storage()): ProCacheEntry | null {
  if (!userId || !store) return null;
  try {
    const value = JSON.parse(store.getItem(proCacheKey(userId)) ?? 'null') as ProCacheEntry | null;
    return value && value.ownerId === userId && value.entitlement && typeof value.checkedAt === 'string' ? value : null;
  } catch { return null; }
}

export function writeProCache(userId: string, entitlement: Entitlement, store: Pick<Storage, 'setItem'> | undefined = storage()) {
  const entry: ProCacheEntry = { ownerId: userId, entitlement, checkedAt: new Date().toISOString() };
  try { store?.setItem(proCacheKey(userId), JSON.stringify(entry)); } catch { /* storage full or blocked: the phone simply stays Free */ }
}

export function clearProCache(userId: string, store: Pick<Storage, 'removeItem'> | undefined = storage()) {
  try { store?.removeItem(proCacheKey(userId)); } catch { /* nothing to clear */ }
}

/** Whether to show Pro screens right now. Anything missing, malformed or past the offline grace is Free. */
export const proActiveFor = (userId: string | undefined, now: number, store?: Pick<Storage, 'getItem'>) => cacheIsPro(readProCache(userId, store), now);
