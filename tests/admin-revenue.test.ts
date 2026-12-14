import assert from 'node:assert/strict';
import test from 'node:test';
import { buildAdminOverview } from '../src/core/admin-overview';
import {
  buildRevenue, monthWindow, nextPeriodEnd, planManualPayment, receivedAtFor, revenueCsv, validatePaymentRequest, type RevenuePayment,
} from '../src/core/admin-revenue';
import { DEFAULT_PLANS, ProError, type SubscriptionRecord } from '../src/core/entitlements';

const DAY = 86_400_000;
const NOW = Date.parse('2026-12-14T10:00:00Z');
const iso = (days: number, hours = 0) => new Date(NOW + days * DAY + hours * 3_600_000).toISOString();
const OWNER = '11111111-1111-4111-8111-111111111111';

const sub = (ownerId: string, over: Partial<SubscriptionRecord> = {}): SubscriptionRecord => ({
  ownerId, planKey: 'pro_monthly', status: 'active', trialEndsAt: null, currentPeriodEnd: iso(10), provider: 'manual', providerLabel: 'JazzCash',
  providerRef: null, priceSnapshotRs: 2500, discountCode: null, activeClubId: null, cancelledAt: null, trialUsed: true, createdAt: iso(-60), ...over,
});
const pay = (id: string, ownerId: string, receivedAt: string, amountRs: number, method = 'jazzcash'): RevenuePayment => ({ id, ownerId, receivedAt, amountRs, method, reference: null });
const owners = ['a', 'b', 'c', 'd'].map(id => ({ ownerId: id, club: 'Club ' + id, city: 'Rawalpindi' }));

test('months fall back to the current Karachi month for anything invalid or in the future', () => {
  assert.equal(monthWindow(undefined, NOW).key, '2026-12');
  assert.equal(monthWindow('2026-13', NOW).key, '2026-12');
  assert.equal(monthWindow('2027-01', NOW).key, '2026-12');
  assert.equal(monthWindow('nonsense', NOW).key, '2026-12');
  const november = monthWindow('2026-11', NOW);
  assert.deepEqual([november.key, november.label, november.current, november.previous, november.next], ['2026-11', 'November 2026', false, '2026-10', '2026-12']);
  assert.equal(monthWindow('2026-12', NOW).next, null);
  assert.equal(monthWindow('2027-01', Date.parse('2027-01-02T00:00:00Z')).previous, '2026-12');
});

test('revenue uses the same MRR as the overview and counts payments in the Karachi month', () => {
  const subscriptions = [sub('a'), sub('b', { planKey: 'pro_yearly', priceSnapshotRs: 25_000 }), sub('c', { status: 'trialing', trialEndsAt: iso(9), currentPeriodEnd: null })];
  const payments = [
    pay('p1', 'a', '2026-12-12T08:00:00Z', 2500), pay('p2', 'b', '2026-12-11T08:00:00Z', 25_000, 'bank'),
    pay('p3', 'a', '2026-11-30T20:00:00Z', 2500), // 1 Dec in Karachi: this month
    pay('p4', 'a', '2026-11-30T18:00:00Z', 999), // 30 Nov in Karachi: last month
  ];
  const revenue = buildRevenue({ subscriptions, payments, owners }, NOW);
  assert.equal(revenue.mrrRs, buildAdminOverview({ clubs: [], subscriptions, payments: [] }, NOW).mrrRs);
  assert.deepEqual([revenue.monthly, revenue.yearly, revenue.runRateRs], [1, 1, revenue.mrrRs * 12]);
  assert.deepEqual([revenue.collectedRs, revenue.paymentCount], [30_000, 3]);
  const november = buildRevenue({ subscriptions, payments, owners, month: '2026-11' }, NOW);
  assert.deepEqual([november.collectedRs, november.paymentCount], [999, 1]);
});

test('overdue lists manual owners past their period, flags paused ones and shows only on the current month', () => {
  const subscriptions = [sub('a', { currentPeriodEnd: iso(-6) }), sub('b', { currentPeriodEnd: iso(-9), priceSnapshotRs: 3000 }), sub('c', { currentPeriodEnd: iso(-1), status: 'cancel_scheduled' }),
    sub('d', { provider: 'google_play', currentPeriodEnd: iso(-2) })];
  const revenue = buildRevenue({ subscriptions, payments: [pay('p1', 'c', iso(-2), 2500)], owners }, NOW);
  assert.deepEqual(revenue.overdue, { rs: 5500, owners: 2 });
  assert.deepEqual(revenue.rows.map(r => [r.kind, r.club, r.paused]), [['overdue', 'Club a', false], ['overdue', 'Club b', true], ['paid', 'Club c', false]]);
  assert.equal(buildRevenue({ subscriptions, payments: [], owners, month: '2026-11' }, NOW).rows.length, 0);
});

test('method mix shares add up from amounts and the renewing list skips trials and cancelled plans', () => {
  const subscriptions = [sub('a', { currentPeriodEnd: iso(2) }), sub('b', { currentPeriodEnd: iso(5) }), sub('c', { currentPeriodEnd: iso(3), status: 'cancel_scheduled' }),
    sub('d', { currentPeriodEnd: null, status: 'trialing', trialEndsAt: iso(3) }), sub('e', { currentPeriodEnd: iso(9) })];
  const revenue = buildRevenue({ subscriptions, owners, payments: [pay('1', 'a', iso(-1), 7500, 'google_play'), pay('2', 'b', iso(-1), 2500, 'jazzcash')] }, NOW);
  assert.deepEqual(revenue.methodMix.map(m => [m.label, m.share]), [['Google Play', 75], ['JazzCash', 25]]);
  assert.deepEqual(revenue.renewing.map(r => r.club), ['Club a', 'Club b']);
  assert.match(revenueCsv(revenue), /"Paid","Club a","Google Play","7500"/);
});

const body = (over: Record<string, unknown> = {}) => ({ ownerId: OWNER, planKey: 'pro_monthly', method: 'jazzcash', amountRs: 2500, receivedDay: '2026-12-14', reference: ' JC-48271936 ', ...over });
const refused = (input: unknown, code: string) => assert.throws(() => validatePaymentRequest(input, NOW), (e: unknown) => e instanceof ProError && e.status === 400 && e.code === code);

test('a payment request is checked field by field and the reference is trimmed', () => {
  const ok = validatePaymentRequest(body(), NOW);
  assert.deepEqual([ok.reference, ok.method, ok.amountRs], ['JC-48271936', 'jazzcash', 2500]);
  assert.equal(validatePaymentRequest(body({ reference: '   ' }), NOW).reference, null);
  assert.equal(validatePaymentRequest(body({ reference: undefined }), NOW).reference, null);
  refused(null, 'INVALID_PAYMENT');
  refused(body({ ownerId: 'x; drop' }), 'INVALID_OWNER');
  refused(body({ planKey: 'free' }), 'INVALID_PLAN');
  refused(body({ method: 'google_play' }), 'INVALID_METHOD');
  refused(body({ amountRs: 0 }), 'INVALID_AMOUNT');
  refused(body({ amountRs: 25.5 }), 'INVALID_AMOUNT');
  refused(body({ amountRs: '2500' }), 'INVALID_AMOUNT');
  refused(body({ amountRs: 1_000_001 }), 'INVALID_AMOUNT');
  refused(body({ receivedDay: '2026-02-30' }), 'INVALID_DATE');
  refused(body({ receivedDay: '2026-12-15' }), 'FUTURE_DATE');
  refused(body({ receivedDay: '2025-01-01' }), 'OLD_DATE');
  refused(body({ reference: 'a'.repeat(61) }), 'INVALID_REFERENCE');
  refused(body({ reference: 'line\nbreak' }), 'INVALID_REFERENCE');
  refused(body({ reference: 42 }), 'INVALID_REFERENCE');
});

test('the stored time is noon in Karachi on the chosen day and never in the future', () => {
  assert.equal(new Date(receivedAtFor('2026-12-10', NOW)).toISOString(), '2026-12-10T07:00:00.000Z');
  const earlyMorning = Date.parse('2026-12-14T05:00:00Z'); // 10:00 in Karachi, before noon
  assert.equal(receivedAtFor('2026-12-14', earlyMorning), earlyMorning);
});

test('recording a payment runs Pro one period from the later of the payment date and the current end, and the screen preview agrees', () => {
  const existing = sub(OWNER, { currentPeriodEnd: iso(5) });
  const request = validatePaymentRequest(body({ receivedDay: '2026-12-10' }), NOW);
  const result = planManualPayment(existing, DEFAULT_PLANS, request, NOW, 'Baize and Co.');
  assert.equal(result.subscription.currentPeriodEnd, nextPeriodEnd(existing.currentPeriodEnd, 'month', receivedAtFor('2026-12-10', NOW)));
  assert.ok(Date.parse(result.subscription.currentPeriodEnd!) > Date.parse(existing.currentPeriodEnd!) + 27 * DAY);
  assert.equal(result.subscription.status, 'active');
  assert.equal(result.subscription.priceSnapshotRs, 2500);
  assert.equal(result.payment.periodStart.toISOString(), existing.currentPeriodEnd);
  assert.equal(result.payment.reference, 'JC-48271936');
  assert.match(result.audit, /^Recorded Rs 2,500 \(JazzCash\) for Baize and Co\. · Pro runs until \d+ \w+ 2027$/);
  assert.ok(!result.audit.includes('JC-48271936'));
});

test('an overdue owner restarts from the payment date, and a first payment creates the subscription', () => {
  const late = planManualPayment(sub(OWNER, { currentPeriodEnd: iso(-9), status: 'active' }), DEFAULT_PLANS, validatePaymentRequest(body(), NOW), NOW, 'Club');
  const noonToday = receivedAtFor('2026-12-14', NOW);
  assert.equal(late.subscription.currentPeriodEnd, nextPeriodEnd(null, 'month', noonToday));
  assert.equal(late.payment.periodStart.getTime(), noonToday);
  const first = planManualPayment(null, DEFAULT_PLANS, validatePaymentRequest(body({ planKey: 'pro_yearly', amountRs: 25_000 }), NOW), NOW, 'Club');
  assert.deepEqual([first.subscription.planKey, first.subscription.provider, first.subscription.priceSnapshotRs, first.subscription.providerLabel], ['pro_yearly', 'manual', 25_000, 'JazzCash']);
});

test('an inactive or missing plan is refused', () => {
  const plans = DEFAULT_PLANS.map(p => p.key === 'pro_yearly' ? { ...p, active: false } : p);
  assert.throws(() => planManualPayment(null, plans, validatePaymentRequest(body({ planKey: 'pro_yearly' }), NOW), NOW, 'Club'), (e: unknown) => e instanceof ProError && e.code === 'INVALID_PLAN');
});
