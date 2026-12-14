import assert from 'node:assert/strict';
import test from 'node:test';
import { buildAdminOverview, type AdminClubInput } from '../src/core/admin-overview';
import type { SubscriptionRecord } from '../src/core/entitlements';

const DAY = 86_400_000;
const NOW = Date.parse('2026-12-14T10:00:00Z');
const iso = (offsetDays: number) => new Date(NOW + offsetDays * DAY).toISOString();

const sub = (ownerId: string, over: Partial<SubscriptionRecord> = {}): SubscriptionRecord => ({
  ownerId, planKey: 'pro_monthly', status: 'active', trialEndsAt: null, currentPeriodEnd: iso(10), provider: 'manual', providerLabel: 'JazzCash',
  providerRef: null, priceSnapshotRs: 2500, discountCode: null, activeClubId: null, cancelledAt: null, trialUsed: true, createdAt: iso(-60), ...over,
});
const club = (id: string, ownerId: string | null, over: Partial<AdminClubInput> = {}): AdminClubInput =>
  ({ id, name: 'Club ' + id, city: 'Rawalpindi', ownerId, lastSync: iso(-1), ...over });

test('monthly revenue counts paying owners only and spreads a yearly plan over twelve months', () => {
  const overview = buildAdminOverview({
    clubs: [],
    subscriptions: [
      sub('monthly'),
      sub('yearly', { planKey: 'pro_yearly', priceSnapshotRs: 25_000 }),
      sub('trial', { status: 'trialing', trialEndsAt: iso(20), currentPeriodEnd: null }),
      sub('paused', { status: 'paused' }),
      sub('expired', { currentPeriodEnd: iso(-40) }),
    ],
    payments: [],
  }, NOW);
  assert.equal(overview.mrrRs, 2500 + Math.round(25_000 / 12));
  assert.equal(overview.payingOwners, 2);
});

test('a club takes the plan of its owner and an unowned or paused club counts as Free', () => {
  const { clubs, planMix } = buildAdminOverview({
    clubs: [club('a', 'monthly'), club('b', 'monthly'), club('c', 'yearly'), club('d', 'trial'), club('e', 'paused'), club('f', null)],
    subscriptions: [
      sub('monthly'), sub('yearly', { planKey: 'pro_yearly', priceSnapshotRs: 25_000 }),
      sub('trial', { status: 'trialing', trialEndsAt: iso(3), currentPeriodEnd: null }), sub('paused', { status: 'paused' }),
    ],
    payments: [],
  }, NOW);
  assert.deepEqual(clubs, { total: 6, pro: 3, trial: 1, free: 2 });
  assert.deepEqual(planMix.map(row => row.clubs), [2, 1, 1, 2]);
});

test('trials ending inside seven days are counted, later and finished trials are not', () => {
  const trial = (id: string, days: number) => sub(id, { status: 'trialing', trialEndsAt: iso(days), currentPeriodEnd: null });
  const { trialsEnding } = buildAdminOverview({ clubs: [], payments: [], subscriptions: [trial('soon', 5), trial('edge', 7), trial('later', 8), trial('over', -1)] }, NOW);
  assert.equal(trialsEnding, 2);
});

test('cancellations count only this Karachi month and are shown as a share of owners who paid or cancelled', () => {
  const { cancelledThisMonth, cancelledShare } = buildAdminOverview({
    clubs: [], payments: [],
    subscriptions: [sub('a'), sub('b'), sub('c'), sub('gone', { status: 'paused', cancelledAt: iso(-3) }), sub('old', { status: 'paused', cancelledAt: iso(-40) })],
  }, NOW);
  assert.equal(cancelledThisMonth, 1);
  assert.equal(cancelledShare, 25);
  assert.equal(buildAdminOverview({ clubs: [], payments: [], subscriptions: [] }, NOW).cancelledShare, null);
});

test('payments are grouped by Karachi month for the last six months, oldest first', () => {
  const { payments } = buildAdminOverview({
    clubs: [], subscriptions: [],
    payments: [
      { receivedAt: '2026-12-02T08:00:00Z', amountRs: 2500 }, { receivedAt: '2026-12-10T08:00:00Z', amountRs: 25_000 },
      { receivedAt: '2026-11-30T20:00:00Z', amountRs: 2500 }, // 1 Dec in Karachi
      { receivedAt: '2026-11-15T08:00:00Z', amountRs: 5000 }, { receivedAt: '2025-01-01T08:00:00Z', amountRs: 999 },
    ],
  }, NOW);
  assert.deepEqual(payments.map(row => row.label), ['Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']);
  assert.deepEqual(payments.map(row => row.amountRs), [0, 0, 0, 0, 5000, 30_000]);
});

test('cities are ranked by club count with a blank city shown as Not set, capped at five', () => {
  const names = ['Rawalpindi', 'Karachi', 'Lahore', 'Islamabad', 'Peshawar', 'Quetta'];
  const clubs = names.flatMap((city, i) => Array.from({ length: names.length - i }, (_, n) => club(city + n, null, { city })));
  clubs.push(club('blank', null, { city: '   ' }));
  const { cities, cityCount } = buildAdminOverview({ clubs, subscriptions: [], payments: [] }, NOW);
  assert.deepEqual(cities.map(row => row.name), ['Rawalpindi', 'Karachi', 'Lahore', 'Islamabad', 'Peshawar']);
  assert.equal(cityCount, 7);
  assert.equal(cities[0].clubs, 6);
});

test('needs attention lists late payments first, then stale syncs, then trials, with the real numbers', () => {
  const { attention, attentionTotal } = buildAdminOverview({
    clubs: [
      club('late', 'late', { name: 'Baize and Co.' }), club('stale', 'ok', { name: 'Green Felt Club', city: 'Westridge', lastSync: iso(-9) }),
      club('fresh', 'ok2', { lastSync: iso(-6) }), club('trial', 'trial', { name: 'Cue Masters' }),
      club('free', null, { lastSync: iso(-30) }),
    ],
    subscriptions: [
      sub('late', { currentPeriodEnd: iso(-6) }), sub('ok'), sub('ok2'),
      sub('trial', { status: 'trialing', trialEndsAt: iso(5), currentPeriodEnd: null }),
    ],
    payments: [],
  }, NOW);
  assert.equal(attentionTotal, 3);
  assert.deepEqual(attention.map(item => item.kind), ['late_payment', 'stale_sync', 'trial_ending']);
  assert.equal(attention[0].title, 'Baize and Co. payment is 6 days late');
  assert.equal(attention[0].detail, 'Rs 2,500 · JazzCash');
  assert.equal(attention[1].title, 'Green Felt Club has not synced in 9 days');
  assert.equal(attention[2].title, 'Cue Masters trial ends in 5 days');
});

test('an owner whose Pro already paused is not nagged about payment or sync, and the list is capped at six', () => {
  const owners = Array.from({ length: 8 }, (_, i) => 'o' + i);
  const overview = buildAdminOverview({
    clubs: [club('p', 'paused', { lastSync: iso(-30) }), ...owners.map(id => club(id, id))],
    subscriptions: [sub('paused', { status: 'paused', currentPeriodEnd: iso(-30) }), ...owners.map(id => sub(id, { currentPeriodEnd: iso(-2) }))],
    payments: [],
  }, NOW);
  assert.equal(overview.attentionTotal, 8);
  assert.equal(overview.attention.length, 6);
  assert.ok(overview.attention.every(item => item.kind === 'late_payment'));
});
