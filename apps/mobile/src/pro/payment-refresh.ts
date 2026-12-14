import type { Entitlement } from '../../../../src/core/entitlements';
import { PAYMENT_MANUAL } from '../pro-gate';
import { readPaymentCache, writePaymentCache, type PaymentCache } from './payment-cache';
import { fetchPaymentInfo, fetchPayments, restorePro, type ProAuth } from './pro-api';

/**
 * One refresh: the entitlement, the payments list and (only in builds that show manual payment details) the payment
 * info, all with the same short-lived token. A failure of the info request alone keeps the previous info.
 */
export async function refreshBilling(auth: ProAuth, previous: PaymentCache | null): Promise<{ entitlement: Entitlement; cache: PaymentCache }> {
  const [entitlement, payments] = await Promise.all([restorePro(auth), fetchPayments(auth)]);
  const info = PAYMENT_MANUAL ? await fetchPaymentInfo(auth).catch(() => previous?.info ?? null) : null;
  writePaymentCache(auth.ownerId, { payments, info });
  return { entitlement, cache: readPaymentCache(auth.ownerId) ?? { ownerId: auth.ownerId, fetchedAt: new Date().toISOString(), payments, info } };
}
