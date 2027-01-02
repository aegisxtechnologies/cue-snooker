import assert from 'node:assert/strict';
import test from 'node:test';
import { applyManualPayment, ManualProvider, NotConfiguredProvider, StubProvider } from '../src/core/billing';
import {
  addPeriod, assertWithinLimit, cacheIsPro, DEFAULT_PLANS, entitlementFor, OFFLINE_GRACE_DAYS, PRO_FEATURES, ProError, type PlanConfig,
  type ProFeature, type SubscriptionRecord,
} from '../src/core/entitlements';
import { cancel, currentEntitlement, InMemoryProStore, listPlans, requireEntitlement, restorePurchase, resume, subscribe, type ProDeps } from '../src/core/pro-service';
import { chooseProvider } from '../src/lib/billing-config';

const DAY = 86_400_000;
const T0 = Date.parse('2026-12-14T10:00:00Z');
function deps(now = { t: T0 }, provider = new StubProvider(), plans?: PlanConfig[]) {
  const store = new InMemoryProStore(plans);
  const d: ProDeps = { store, provider, now: () => now.t };
  return { d, store, now };
}
const refused = async (promise: Promise<unknown>, status: number, code: string) =>
  assert.rejects(promise, (e: unknown) => e instanceof ProError && e.status === status && e.code === code);

test('a new owner is Free: no features, free limits, no Pro state', async () => {
  const { d } = deps();
  const e = await currentEntitlement(d, 'owner-1');
  assert.equal(e.state, 'free'); assert.equal(e.pro, false); assert.deepEqual(e.features, []);
  assert.deepEqual(e.limits, { clubs: 1, devices: 1, staff: 0 });
});

test('every Pro feature is refused for a Free account on the server (HTTP 402 PRO_REQUIRED)', async () => {
  const { d } = deps();
  for (const feature of PRO_FEATURES) await refused(requireEntitlement(d, 'free-owner', feature), 402, 'PRO_REQUIRED');
});

test('a trial gives Pro for the configured trial days, then the owner is paused, not deleted', async () => {
  const { d, now, store } = deps();
  const e = await subscribe(d, 'o1', { planKey: 'pro_yearly' });
  assert.equal(e.state, 'pro'); assert.equal(e.trial, true); assert.equal(e.status, 'trialing'); assert.equal(e.periodLabel, 'Trial ends');
  assert.equal(Date.parse(e.periodEnd!), T0 + 14 * DAY);
  for (const f of PRO_FEATURES) await requireEntitlement(d, 'o1', f);
  now.t = T0 + 14 * DAY + 1;
  const after = await currentEntitlement(d, 'o1');
  assert.equal(after.state, 'paused'); assert.equal(after.pro, false); assert.deepEqual(after.limits, { clubs: 1, devices: 1, staff: 0 });
  await refused(requireEntitlement(d, 'o1', 'sync'), 402, 'PRO_REQUIRED');
  assert.ok(await store.subscription('o1'), 'the subscription row is kept');
});

test('trial days, prices and limits come from the plan configuration, not from code', async () => {
  const plans = DEFAULT_PLANS.map(p => p.key === 'pro_monthly' ? { ...p, priceRs: 3100, trialDays: 3, maxClubs: 7, maxDevices: 9, maxStaff: 20 } : { ...p });
  const { d } = deps({ t: T0 }, new StubProvider(), plans);
  const e = await subscribe(d, 'o2', { planKey: 'pro_monthly' });
  assert.equal(e.priceRs, 3100); assert.deepEqual(e.limits, { clubs: 7, devices: 9, staff: 20 });
  assert.equal(Date.parse(e.periodEnd!), T0 + 3 * DAY);
  assert.deepEqual((await listPlans(d)).map(p => p.priceRs), [0, 3100, 25000]);
});

test('price changes apply to new subscribers only (the sign-up price is kept)', async () => {
  const { d, store } = deps();
  await subscribe(d, 'early', { planKey: 'pro_yearly' });
  store.planRows = store.planRows.map(p => p.key === 'pro_yearly' ? { ...p, priceRs: 30000 } : p);
  assert.equal((await currentEntitlement(d, 'early')).priceRs, 25000);
  await subscribe(d, 'late', { planKey: 'pro_yearly' });
  assert.equal((await currentEntitlement(d, 'late')).priceRs, 30000);
});

test('only active Pro plans can be bought; inactive and free plans are rejected', async () => {
  const plans = DEFAULT_PLANS.map(p => p.key === 'pro_monthly' ? { ...p, active: false } : { ...p });
  const { d } = deps({ t: T0 }, new StubProvider(), plans);
  await refused(subscribe(d, 'o', { planKey: 'pro_monthly' }), 400, 'INVALID_PLAN');
  await refused(subscribe(d, 'o', { planKey: 'free' }), 400, 'INVALID_PLAN');
  await refused(subscribe(d, 'o', { planKey: 'anything' }), 400, 'INVALID_PLAN');
  assert.ok(!(await listPlans(d)).some(p => p.key === 'pro_monthly'));
});

test('subscribing twice is refused; cancelling keeps Pro until the period ends', async () => {
  const { d, now } = deps();
  await subscribe(d, 'o3', { planKey: 'pro_monthly' });
  await refused(subscribe(d, 'o3', { planKey: 'pro_yearly' }), 409, 'ALREADY_PRO');
  const c = await cancel(d, 'o3', { activeClubId: 'club-b' });
  assert.equal(c.cancelScheduled, true); assert.equal(c.pro, true); assert.equal(c.periodLabel, 'Ends'); assert.equal(c.activeClubId, 'club-b');
  await requireEntitlement(d, 'o3', 'sync');
  now.t = T0 + 15 * DAY;
  assert.equal((await currentEntitlement(d, 'o3')).state, 'paused');
  await refused(cancel(d, 'o3'), 409, 'NOT_PRO');
});

test('Keep Pro (resume) undoes a scheduled cancel, and a trial returns to trialing', async () => {
  const { d } = deps();
  await subscribe(d, 'o4', { planKey: 'pro_yearly' });
  await cancel(d, 'o4');
  const e = await resume(d, 'o4');
  assert.equal(e.cancelScheduled, false); assert.equal(e.status, 'trialing');
  await refused(resume(deps().d, 'nobody'), 409, 'NOT_PRO');
});

test('a second subscribe after a trial is not another free trial (stub)', async () => {
  const { d, now } = deps();
  await subscribe(d, 'o5', { planKey: 'pro_monthly' });
  now.t = T0 + 20 * DAY;
  const again = await subscribe(d, 'o5', { planKey: 'pro_monthly' });
  assert.equal(again.status, 'active'); assert.equal(again.trial, false);
  assert.equal(Date.parse(again.periodEnd!), addPeriod(now.t, 'month'));
});

test('cancel validates the chosen club', async () => {
  const { d } = deps();
  await subscribe(d, 'o6', { planKey: 'pro_monthly' });
  await refused(cancel(d, 'o6', { activeClubId: 12 }), 400, 'INVALID_CLUB');
  await refused(cancel(d, 'o6', { activeClubId: 'x'.repeat(65) }), 400, 'INVALID_CLUB');
});

test('cancel: null picks the main club, leaving it out keeps the earlier pick', async () => {
  const { d, store } = deps();
  await subscribe(d, 'o9', { planKey: 'pro_monthly' });
  await store.saveSubscription({ ...(await store.subscription('o9'))!, activeClubId: 'club-b' });
  assert.equal((await cancel(d, 'o9')).activeClubId, 'club-b');
  await resume(d, 'o9');
  assert.equal((await cancel(d, 'o9', { activeClubId: null })).activeClubId, null);
});

test('callers without an owner id are refused', async () => {
  const { d } = deps();
  await refused(currentEntitlement(d, ''), 401, 'AUTH_REQUIRED');
  await refused(subscribe(d, undefined as unknown as string, { planKey: 'pro_monthly' }), 401, 'AUTH_REQUIRED');
});

test('plan limits are enforced one past the limit', async () => {
  const { d } = deps();
  const pro = await subscribe(d, 'o7', { planKey: 'pro_monthly' });
  assertWithinLimit(pro, 'clubs', 2);
  assert.throws(() => assertWithinLimit(pro, 'clubs', 3), (e: unknown) => e instanceof ProError && e.code === 'LIMIT_REACHED');
  assert.throws(() => assertWithinLimit(entitlementFor(null, DEFAULT_PLANS, T0), 'staff', 0), (e: unknown) => e instanceof ProError && e.status === 402);
});

test('billing screen data: Google Play renews, manual shows the next payment due, nothing is invented', () => {
  const base: SubscriptionRecord = {
    ownerId: 'o', planKey: 'pro_yearly', status: 'active', trialEndsAt: null, currentPeriodEnd: new Date(T0 + 300 * DAY).toISOString(),
    provider: 'google_play', providerLabel: null, providerRef: null, priceSnapshotRs: 25000, discountCode: null, activeClubId: null,
    cancelledAt: null, trialUsed: true, createdAt: new Date(T0).toISOString(),
  };
  const play = entitlementFor(base, DEFAULT_PLANS, T0);
  assert.equal(play.billedBy, 'Google Play'); assert.equal(play.periodLabel, 'Renews'); assert.equal(play.status, 'active');
  const manual = entitlementFor({ ...base, provider: 'manual', providerLabel: 'JazzCash', planKey: 'pro_monthly', priceSnapshotRs: 2500 }, DEFAULT_PLANS, T0);
  assert.equal(manual.billedBy, 'JazzCash'); assert.equal(manual.periodLabel, 'Next payment due');
  assert.equal(JSON.stringify(manual).includes('providerRef'), false, 'no provider reference reaches the phone');
});

test('manual provider: the owner cannot start it; an admin payment extends Pro from the later date', async () => {
  const { d } = deps({ t: T0 }, new ManualProvider() as unknown as StubProvider);
  await refused(subscribe(d, 'm1', { planKey: 'pro_monthly' }), 409, 'BILLING_MANUAL');
  const monthly = DEFAULT_PLANS.find(p => p.key === 'pro_monthly')!;
  const first = applyManualPayment('m1', null, monthly, { receivedAt: T0, methodLabel: 'JazzCash', reference: 'JC-1' });
  assert.equal(first.provider, 'manual'); assert.equal(first.providerLabel, 'JazzCash'); assert.equal(first.status, 'active');
  assert.equal(first.currentPeriodEnd, new Date(addPeriod(T0, 'month')).toISOString());
  const early = applyManualPayment('m1', first, monthly, { receivedAt: T0 + 5 * DAY, methodLabel: 'JazzCash' });
  assert.equal(early.currentPeriodEnd, new Date(addPeriod(addPeriod(T0, 'month'), 'month')).toISOString(), 'paying early does not lose days');
  const store = new InMemoryProStore(); await store.saveSubscription(first);
  const e = await currentEntitlement({ store, provider: new ManualProvider(), now: () => T0 + DAY }, 'm1');
  assert.equal(e.pro, true); assert.equal(e.billedBy, 'JazzCash');
});

test('billing provider choice: production never falls back to the stub, Google Play refuses until it exists', async () => {
  assert.ok(chooseProvider({ NODE_ENV: 'development' }) instanceof StubProvider);
  assert.ok(chooseProvider({ NODE_ENV: 'production' }) instanceof NotConfiguredProvider);
  assert.ok(chooseProvider({ NODE_ENV: 'production', BILLING_PROVIDER: 'stub' }) instanceof NotConfiguredProvider);
  assert.ok(chooseProvider({ NODE_ENV: 'production', BILLING_PROVIDER: 'manual' }) instanceof ManualProvider);
  const { d } = deps({ t: T0 }, chooseProvider({ NODE_ENV: 'production', BILLING_PROVIDER: 'google_play' }) as unknown as StubProvider);
  await refused(subscribe(d, 'g1', { planKey: 'pro_yearly' }), 503, 'BILLING_NOT_CONFIGURED');
  assert.equal((await restorePurchase(d, 'g1')).state, 'free');
});

test('phone cache: fails closed, honours the 7-day offline grace after the period end', () => {
  const sub: SubscriptionRecord = {
    ownerId: 'o', planKey: 'pro_monthly', status: 'active', trialEndsAt: null, currentPeriodEnd: new Date(T0).toISOString(),
    provider: 'manual', providerLabel: 'JazzCash', providerRef: null, priceSnapshotRs: 2500, discountCode: null, activeClubId: null,
    cancelledAt: null, trialUsed: true, createdAt: new Date(T0 - 30 * DAY).toISOString(),
  };
  const entitlement = entitlementFor(sub, DEFAULT_PLANS, T0 - DAY);
  const cache = { ownerId: 'o', entitlement, checkedAt: new Date(T0 - DAY).toISOString() };
  assert.equal(cacheIsPro(cache, T0 - 1), true);
  assert.equal(cacheIsPro(cache, T0 + OFFLINE_GRACE_DAYS * DAY), true, 'still Pro on the last grace instant');
  assert.equal(cacheIsPro(cache, T0 + OFFLINE_GRACE_DAYS * DAY + 1), false, 'Free once grace is over');
  assert.equal(cacheIsPro(null, T0), false);
  assert.equal(cacheIsPro({ ...cache, entitlement: { ...entitlement, pro: false } }, T0 - 1), false);
  assert.equal(cacheIsPro({ ...cache, entitlement: { ...entitlement, periodEnd: null } }, T0 - 1), false);
  assert.equal(cacheIsPro({ ...cache, entitlement: { ...entitlement, periodEnd: 'garbage' } }, T0 - 1), false);
  assert.equal(cacheIsPro({ ownerId: 'o' } as never, T0 - 1), false);
});

test('phone cache: an edited period end or check time does not keep Pro', () => {
  const sub: SubscriptionRecord = {
    ownerId: 'o', planKey: 'pro_yearly', status: 'active', trialEndsAt: null, currentPeriodEnd: new Date(T0 + 365 * DAY).toISOString(),
    provider: 'manual', providerLabel: 'JazzCash', providerRef: null, priceSnapshotRs: 25000, discountCode: null, activeClubId: null,
    cancelledAt: null, trialUsed: true, createdAt: new Date(T0 - DAY).toISOString(),
  };
  const entitlement = entitlementFor(sub, DEFAULT_PLANS, T0);
  const genuine = { ownerId: 'o', entitlement, checkedAt: new Date(T0).toISOString() };
  assert.equal(cacheIsPro(genuine, T0 + 365 * DAY + OFFLINE_GRACE_DAYS * DAY), true, 'a real yearly plan checked once keeps its full year and grace');
  const forever = { ...genuine, entitlement: { ...entitlement, periodEnd: '2099-01-01T00:00:00.000Z' } };
  assert.equal(cacheIsPro(forever, T0 + 300 * DAY), true);
  assert.equal(cacheIsPro(forever, T0 + (366 + OFFLINE_GRACE_DAYS) * DAY + 1), false, 'a far period end is capped one year after the check');
  assert.equal(cacheIsPro({ ...forever, checkedAt: '2098-12-01T00:00:00.000Z' }, T0), false, 'a check time in the future is not believed');
  assert.equal(cacheIsPro({ ...genuine, checkedAt: 'garbage' }, T0), false);
});

test('feature list is stable for the owner console and the phone', () => {
  const features: ProFeature[] = ['multi_club', 'sync', 'staff', 'backup', 'summary', 'web'];
  assert.deepEqual([...PRO_FEATURES], features);
});
