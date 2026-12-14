// The last payments list (and, in builds that show manual payment details, the last payment info) kept on this
// phone so the billing screens open offline. It is only a copy for drawing the screen: the server stays the
// authority, a damaged or foreign entry is ignored, and a refresh replaces it. No token is stored here.
import type { PaymentDto } from '../../../../src/core/entitlements';
import type { PaymentInfoDto } from '../../../../src/core/pro-payments';

export interface PaymentCache { ownerId: string; fetchedAt: string; payments: PaymentDto[] | null; info: PaymentInfoDto | null }
export const paymentCacheKey = (ownerId: string) => 'cue.pro.payments.v1.' + ownerId;
const DAY = 86_400_000;

const storage = (): Storage | undefined => { try { return typeof localStorage === 'undefined' ? undefined : localStorage; } catch { return undefined; } };
const isPayment = (v: unknown): v is PaymentDto => !!v && typeof v === 'object' && typeof (v as PaymentDto).id === 'string' && typeof (v as PaymentDto).date === 'string'
  && typeof (v as PaymentDto).label === 'string' && Number.isFinite((v as PaymentDto).amountRs);

/** Null when nothing usable is stored. Anything malformed is dropped part by part, never trusted. */
export function readPaymentCache(ownerId: string, store: Pick<Storage, 'getItem'> | undefined = storage()): PaymentCache | null {
  if (!store) return null;
  try {
    const raw = JSON.parse(store.getItem(paymentCacheKey(ownerId)) ?? 'null') as Partial<PaymentCache> | null;
    if (!raw || raw.ownerId !== ownerId || typeof raw.fetchedAt !== 'string' || !Number.isFinite(Date.parse(raw.fetchedAt))) return null;
    const payments = Array.isArray(raw.payments) && raw.payments.every(isPayment) ? raw.payments : null;
    const info = raw.info && typeof raw.info === 'object' && typeof raw.info.manualPayments === 'boolean' && Array.isArray(raw.info.methods) ? raw.info : null;
    return { ownerId, fetchedAt: raw.fetchedAt, payments, info };
  } catch { return null; }
}
export function writePaymentCache(ownerId: string, next: { payments: PaymentDto[] | null; info: PaymentInfoDto | null }, now = Date.now(), store: Pick<Storage, 'setItem'> | undefined = storage()) {
  const entry: PaymentCache = { ownerId, fetchedAt: new Date(now).toISOString(), ...next };
  try { store?.setItem(paymentCacheKey(ownerId), JSON.stringify(entry)); } catch { /* storage full or blocked: the screen just opens without it */ }
}
export function clearPaymentCache(ownerId: string, store: Pick<Storage, 'removeItem'> | undefined = storage()) {
  try { store?.removeItem(paymentCacheKey(ownerId)); } catch { /* nothing stored */ }
}
/** When the cache is more than a day old, the time to show as "Last updated"; otherwise null (nothing to say). */
export const staleSince = (cache: PaymentCache | null, now: number): string | null =>
  cache && now - Date.parse(cache.fetchedAt) > DAY ? cache.fetchedAt : null;
