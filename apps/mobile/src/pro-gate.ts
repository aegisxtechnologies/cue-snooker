/// <reference path="./dev-flags.d.ts" />
// The only Pro code the Free app loads at start-up. It is tiny, makes no network call and imports
// no Pro screen: it reads a cached flag from this phone and decides whether to show Pro screens.
// The server is the authority; this cache only decides what to draw, and it fails closed (Free).
import { cacheIsPro, type Entitlement, type ProCacheEntry } from '../../../src/core/entitlements';

/** True only in development builds (compile-time). Release builds have this as a constant false. */
export const DEV_TOOLS: boolean = typeof __CUE_DEV_TOOLS__ !== 'undefined' && __CUE_DEV_TOOLS__;

/**
 * True only when this build was made with VITE_PAYMENT_UI="manual" (compile-time). With "off", or when the flag is
 * missing (tests, unknown tools), manual payment instructions are not part of the app. Which value a Google Play
 * release uses is the owner's decision.
 */
export const PAYMENT_MANUAL: boolean = typeof __CUE_PAYMENT_UI__ !== 'undefined' && __CUE_PAYMENT_UI__ === 'manual';

export const proCacheKey = (userId: string) => 'cue.pro.cache.v1.' + userId;
const storage = (): Storage | undefined => { try { return typeof localStorage === 'undefined' ? undefined : localStorage; } catch { return undefined; } };

export function readProCache(userId: string | undefined, store: Pick<Storage, 'getItem'> | undefined = storage()): ProCacheEntry | null {
  if (!userId || !store) return null;
  try {
    const value = JSON.parse(store.getItem(proCacheKey(userId)) ?? 'null') as ProCacheEntry | null;
    return value && value.ownerId === userId && value.entitlement && typeof value.checkedAt === 'string' ? value : null;
  } catch { return null; }
}

export function writeProCache(userId: string, entitlement: Entitlement, store: Pick<Storage, 'setItem'> | undefined = storage(), now = Date.now()) {
  const entry: ProCacheEntry = { ownerId: userId, entitlement, checkedAt: new Date(now).toISOString() };
  try { store?.setItem(proCacheKey(userId), JSON.stringify(entry)); } catch { /* storage full or blocked: the phone simply stays Free */ }
}

export function clearProCache(userId: string, store: Pick<Storage, 'removeItem'> | undefined = storage()) {
  try { store?.removeItem(proCacheKey(userId)); } catch { /* nothing to clear */ }
}

/** Whether to show Pro screens right now. Anything missing, malformed or past the offline grace is Free. */
export const proActiveFor = (userId: string | undefined, now: number, store?: Pick<Storage, 'getItem'>) => cacheIsPro(readProCache(userId, store), now);

// Which club's database opens at start-up. A Free phone never writes these keys, so it always opens the
// original database. Several clubs exist only for Pro; if Pro lapses the phone opens the one club the owner
// kept (or the first), and the other clubs stay on the phone, untouched, until Pro returns.
export const DEFAULT_CLUB_DB = 'cue_club_v1';
export const ACTIVE_CLUB_KEY = 'cue.club.active.v1';
export const clubRegistryKey = (userId: string) => 'cue.pro.clubs.v1.' + userId;
const DB_NAME = /^cue_club_[A-Za-z0-9_]{1,64}$/;

export function retainedDbName(userId: string, store: Pick<Storage, 'getItem'> | undefined = storage()): string {
  if (!store) return DEFAULT_CLUB_DB;
  try {
    const kept = readProCache(userId, store)?.entitlement.activeClubId;
    const registry = JSON.parse(store.getItem(clubRegistryKey(userId)) ?? 'null') as { clubs?: { id: string; dbName: string; archivedAt: string | null }[] } | null;
    const club = kept ? registry?.clubs?.find(c => c.id === kept && !c.archivedAt) : undefined;
    return club && DB_NAME.test(club.dbName) ? club.dbName : DEFAULT_CLUB_DB;
  } catch { return DEFAULT_CLUB_DB; }
}

export function activeDbName(now: number, store: Pick<Storage, 'getItem'> | undefined = storage()): string {
  if (!store) return DEFAULT_CLUB_DB;
  try {
    const raw = store.getItem(ACTIVE_CLUB_KEY);
    if (!raw) return DEFAULT_CLUB_DB;
    const active = JSON.parse(raw) as { ownerId?: unknown; dbName?: unknown };
    if (typeof active.ownerId !== 'string' || typeof active.dbName !== 'string' || !DB_NAME.test(active.dbName)) return DEFAULT_CLUB_DB;
    if (proActiveFor(active.ownerId, now, store)) return active.dbName;
    return retainedDbName(active.ownerId, store);
  } catch { return DEFAULT_CLUB_DB; }
}

export function setActiveClub(ownerId: string, dbName: string, store: Pick<Storage, 'setItem'> | undefined = storage()) {
  if (!DB_NAME.test(dbName)) throw new Error('That club database name is not valid.');
  store?.setItem(ACTIVE_CLUB_KEY, JSON.stringify({ ownerId, dbName }));
}
export function clearActiveClub(store: Pick<Storage, 'removeItem'> | undefined = storage()) {
  try { store?.removeItem(ACTIVE_CLUB_KEY); } catch { /* nothing stored */ }
}
