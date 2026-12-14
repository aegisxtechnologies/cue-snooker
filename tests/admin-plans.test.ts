import assert from 'node:assert/strict';
import test from 'node:test';
import { applyPlanEdits, describePlanEdits, FEATURE_ROWS, planRows, planSubscribers, validatePlanEdits } from '../src/core/admin-plans';
import { DEFAULT_PLANS, ProError, type SubscriptionRecord } from '../src/core/entitlements';

const NOW = Date.parse('2026-12-14T06:00:00Z');
const day = 86_400_000;
const plans = DEFAULT_PLANS.map(plan => ({ ...plan }));
const monthly = { key: 'pro_monthly', priceRs: 2500, maxClubs: 3, maxDevices: 5, maxStaff: 10, trialDays: 14, active: true };
const yearly = { key: 'pro_yearly', priceRs: 25000, maxClubs: 3, maxDevices: 5, maxStaff: 10, trialDays: 14, active: true };
const refused = (body: unknown, code: string) => assert.throws(() => validatePlanEdits(body, plans), (error: unknown) => error instanceof ProError && error.code === code);

test('only plans that actually change are returned, so an untouched save writes nothing', () => {
  assert.deepEqual(validatePlanEdits({ plans: [monthly, yearly] }, plans), []);
  const edits = validatePlanEdits({ plans: [{ ...monthly, priceRs: 3000 }, yearly] }, plans);
  assert.equal(edits.length, 1);
  assert.equal(edits[0].key, 'pro_monthly');
  assert.equal(edits[0].priceRs, 3000);
});

test('Free cannot be edited and unknown plans are refused', () => {
  refused({ plans: [{ ...monthly, key: 'free' }] }, 'INVALID_PLAN');
  refused({ plans: [{ ...monthly, key: 'enterprise' }] }, 'INVALID_PLAN');
  refused({ plans: [monthly, monthly] }, 'INVALID_REQUEST');
  refused({ plans: [] }, 'INVALID_REQUEST');
  refused({}, 'INVALID_REQUEST');
  refused(null, 'INVALID_REQUEST');
});

test('numbers must be whole and inside their bounds', () => {
  refused({ plans: [{ ...monthly, priceRs: -1 }] }, 'INVALID_PRICERS');
  refused({ plans: [{ ...monthly, priceRs: 25.5 }] }, 'INVALID_PRICERS');
  refused({ plans: [{ ...monthly, priceRs: '2500' }] }, 'INVALID_PRICERS');
  refused({ plans: [{ ...monthly, priceRs: 1_000_001 }] }, 'INVALID_PRICERS');
  refused({ plans: [{ ...monthly, maxClubs: 0 }] }, 'INVALID_MAXCLUBS');
  refused({ plans: [{ ...monthly, maxStaff: -1 }] }, 'INVALID_MAXSTAFF');
  refused({ plans: [{ ...monthly, trialDays: 91 }] }, 'INVALID_TRIALDAYS');
  refused({ plans: [{ ...monthly, priceRs: Number.NaN }] }, 'INVALID_PRICERS');
  refused({ plans: [{ ...monthly, active: 'yes' }] }, 'INVALID_ACTIVE');
  assert.equal(validatePlanEdits({ plans: [{ ...monthly, priceRs: 0, maxStaff: 0, trialDays: 0 }] }, plans).length, 1);
});

test('at least one Pro plan stays on sale', () => {
  refused({ plans: [{ ...monthly, active: false }, { ...yearly, active: false }] }, 'NO_ACTIVE_PLAN');
  assert.equal(validatePlanEdits({ plans: [{ ...monthly, active: false }, yearly] }, plans).length, 1);
});

test('the audit sentence names each plan and every changed value', () => {
  const edits = validatePlanEdits({ plans: [{ ...monthly, priceRs: 3000, trialDays: 7 }, { ...yearly, active: false }] }, plans);
  assert.equal(describePlanEdits(plans, edits), 'Pro monthly: price Rs 2,500 to Rs 3,000, trial days 14 to 7; Pro yearly: taken off sale');
});

test('applying edits leaves other plans and the input untouched', () => {
  const edits = validatePlanEdits({ plans: [{ ...monthly, maxDevices: 8 }] }, plans);
  const next = applyPlanEdits(plans, edits);
  assert.equal(next.find(plan => plan.key === 'pro_monthly')!.maxDevices, 8);
  assert.equal(plans.find(plan => plan.key === 'pro_monthly')!.maxDevices, 5);
  assert.deepEqual(next.find(plan => plan.key === 'free'), plans.find(plan => plan.key === 'free'));
});

test('plans are listed Free, monthly, yearly whatever order the database returns them in', () => {
  const shuffled = [plans[2], plans[0], plans[1]];
  assert.deepEqual(planRows(shuffled).map(plan => plan.key), ['free', 'pro_monthly', 'pro_yearly']);
});

test('an empty plan table falls back to the seed values without sharing their objects', () => {
  const rows = planRows(undefined);
  assert.deepEqual(rows, DEFAULT_PLANS);
  rows[0].name = 'Changed';
  assert.equal(DEFAULT_PLANS[0].name, 'Free');
});

test('subscriber counts include only owners who currently have Pro', () => {
  const sub = (ownerId: string, planKey: SubscriptionRecord['planKey'], status: SubscriptionRecord['status'], end: number): SubscriptionRecord => ({
    ownerId, planKey, status, trialEndsAt: null, currentPeriodEnd: new Date(end).toISOString(), provider: 'manual', providerLabel: null, providerRef: null,
    priceSnapshotRs: 2500, discountCode: null, activeClubId: null, cancelledAt: null, trialUsed: false, createdAt: new Date(NOW - 90 * day).toISOString(),
  });
  const counts = planSubscribers([
    sub('a', 'pro_monthly', 'active', NOW + 10 * day), sub('b', 'pro_monthly', 'active', NOW + 5 * day), sub('c', 'pro_yearly', 'active', NOW + 200 * day),
    sub('d', 'pro_monthly', 'expired', NOW - 40 * day), sub('e', 'pro_monthly', 'paused', NOW - 40 * day),
  ], plans, NOW);
  assert.deepEqual(counts, { pro_monthly: 2, pro_yearly: 1 });
});

test('the feature list covers every gated feature once', () => {
  assert.equal(new Set(FEATURE_ROWS.map(row => row.feature)).size, FEATURE_ROWS.length);
  assert.ok(FEATURE_ROWS.every(row => row.label.length > 0));
});
