// DEVELOPMENT ONLY. Runs the real Pro service and the stub billing provider in memory, so the Pro
// screens can be used on a phone with no server. It is imported only behind the compile-time dev flag
// (see pro-api.ts), so it does not exist in release bundles. No network, no payment, nothing real.
import { StubProvider } from '../../../../src/core/billing';
import { DEFAULT_PLANS, type PlanConfig, type SubscriptionRecord } from '../../../../src/core/entitlements';
import { createClub, InMemoryClubStore, type ClubDeps, type ProClubDto, type ProClubRecord } from '../../../../src/core/pro-clubs';
import { DEFAULT_MESSAGE_TEMPLATE, getPaymentInfo, InMemoryPaymentStore, listOwnerPayments, type PaymentDeps, type PaymentSettings } from '../../../../src/core/pro-payments';
import { cancel as cancelService, currentEntitlement, InMemoryProStore, listPlans, restorePurchase, resume as resumeService, subscribe as subscribeService, type ProDeps } from '../../../../src/core/pro-service';

/** localStorage is the only copy, so removing this key (the dev Reset link) really resets the fake. */
export const fakeKey = (ownerId: string) => 'cue.pro.devfake.sub.v1.' + ownerId;
export const fakePaymentsKey = (ownerId: string) => 'cue.pro.devfake.pay.v1.' + ownerId;
export const fakeCodeKey = (ownerId: string) => 'cue.pro.devfake.code.v1.' + ownerId;

/** Each call rebuilds the store from storage, runs the real service, then saves the result back. */
async function run<T>(ownerId: string, action: (deps: ProDeps, store: InMemoryProStore) => Promise<T>): Promise<T> {
  const store = new InMemoryProStore();
  try { const saved = localStorage.getItem(fakeKey(ownerId)); if (saved) await store.saveSubscription(JSON.parse(saved) as SubscriptionRecord); } catch { /* start fresh */ }
  try { const saved = localStorage.getItem(fakePaymentsKey(ownerId)); if (saved) store.paymentRows.set(ownerId, JSON.parse(saved)); } catch { /* start fresh */ }
  const deps: ProDeps = { store, provider: new StubProvider(), now: () => Date.now() };
  try { return await action(deps, store); }
  finally {
    try { const sub = await store.subscription(ownerId); if (sub) localStorage.setItem(fakeKey(ownerId), JSON.stringify(sub)); } catch { /* the fake just forgets */ }
    try { const rows = store.paymentRows.get(ownerId); if (rows) localStorage.setItem(fakePaymentsKey(ownerId), JSON.stringify(rows)); } catch { /* the fake just forgets */ }
  }
}

export const fakeClubsKey = (ownerId: string) => 'cue.pro.devfake.clubs.v1.' + ownerId;
/** Registers a club with the real club rules (plan limit included) against the saved fake subscription. */
export async function registerClub(ownerId: string, club: { id: string; name: string; city: string; address: string }): Promise<ProClubDto> {
  const clubs = new InMemoryClubStore();
  try { for (const row of JSON.parse(localStorage.getItem(fakeClubsKey(ownerId)) ?? '[]') as ProClubRecord[]) await clubs.save(row); } catch { /* start fresh */ }
  try {
    return await run(ownerId, deps => createClub({ ...deps, clubs } as ClubDeps, ownerId, club));
  } finally { try { localStorage.setItem(fakeClubsKey(ownerId), JSON.stringify(await clubs.list(ownerId))); } catch { /* the fake just forgets */ } }
}

export const plans = async (): Promise<PlanConfig[]> => run('plans', deps => listPlans(deps));
export const subscribe = (ownerId: string, planKey: string) => run(ownerId, deps => subscribeService(deps, ownerId, { planKey }));
export const cancel = (ownerId: string, activeClubId?: string) => run(ownerId, deps => cancelService(deps, ownerId, activeClubId ? { activeClubId } : {}));
export const resume = (ownerId: string) => run(ownerId, deps => resumeService(deps, ownerId));
export const restore = (ownerId: string) => run(ownerId, deps => restorePurchase(deps, ownerId));

// ---- manual payments (development only: obviously fake accounts, the same style as prisma/pro-dev-seed.sql) ----------
const FAKE_PAYMENT_SETTINGS: PaymentSettings = {
  whatsappNumber: '03000000009', messageTemplate: DEFAULT_MESSAGE_TEMPLATE,
  easypaisa: { enabled: true, number: '03000000001', title: 'Dev Account' },
  jazzcash: { enabled: true, number: '03000000002', title: 'Dev Account' },
  bank: { enabled: true, bank: 'Dev Bank', title: 'Dev Account', iban: 'PK00DEVB0000000000000000' },
};
export const paymentList = (ownerId: string) => run(ownerId, deps => listOwnerPayments(deps, ownerId));
/** The real "How to pay" rules against the fake subscription. The payment code is created once and kept, like the server does. */
export async function paymentInfo(ownerId: string) {
  const settings = new InMemoryPaymentStore(true, FAKE_PAYMENT_SETTINGS);
  try { const code = localStorage.getItem(fakeCodeKey(ownerId)); if (code) settings.codes.set(ownerId, code); } catch { /* start fresh */ }
  try { return await run(ownerId, deps => getPaymentInfo({ ...deps, settings } as PaymentDeps, ownerId)); }
  finally { try { const code = settings.codes.get(ownerId); if (code) localStorage.setItem(fakeCodeKey(ownerId), code); } catch { /* the fake just forgets */ } }
}

const DAY = 86_400_000;
/**
 * Puts this phone's fake account on manual billing so the manual screens can be seen: paid up (next payment in 10 days),
 * 3 days late (still inside the 7-day grace), or paused (10 days late). Development builds only.
 */
export async function devSimulateManual(ownerId: string, mode: 'active' | 'late' | 'paused') {
  return run(ownerId, async (deps, store) => {
    const monthly = DEFAULT_PLANS.find(p => p.key === 'pro_monthly')!;
    const now = Date.now();
    const end = mode === 'active' ? now + 10 * DAY : mode === 'late' ? now - 3 * DAY - 3_600_000 : now - 10 * DAY;
    const existing = await store.subscription(ownerId);
    await store.saveSubscription({
      ownerId, planKey: 'pro_monthly', status: 'active', trialEndsAt: null, currentPeriodEnd: new Date(end).toISOString(),
      provider: 'manual', providerLabel: 'JazzCash', providerRef: null, priceSnapshotRs: monthly.priceRs, discountCode: null,
      activeClubId: existing?.activeClubId ?? null, cancelledAt: null, trialUsed: true, createdAt: existing?.createdAt ?? new Date(now - 60 * DAY).toISOString(),
    });
    store.paymentRows.set(ownerId, [{ id: 'dev-payment-1', date: new Date(end - 30 * DAY).toISOString(), label: 'JazzCash', amountRs: monthly.priceRs }]);
    return currentEntitlement(deps, ownerId);
  });
}
