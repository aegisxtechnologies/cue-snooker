import assert from 'node:assert/strict';
import test from 'node:test';
import { afterPayment, amountDue, checkRedeem, describeDiscount, discountNote, normalizeCode, usedText, validateDiscount, type DiscountCode } from '../src/core/discounts';
import { applyManualPayment, StubProvider } from '../src/core/billing';
import { InMemoryProStore, subscribe } from '../src/core/pro-service';
import { DEFAULT_PLANS, ProError, type SubscriptionRecord } from '../src/core/entitlements';

const refused = (run: () => unknown, code: string) => assert.throws(run, (error: unknown) => error instanceof ProError && error.code === code);
const NOW = Date.parse('2026-12-14T06:00:00Z');
const code = (extra: Partial<DiscountCode> = {}): DiscountCode => ({ code: 'FOUNDER50', percentOff: 50, periods: 3, maxUses: 20, used: 6, active: true, ...extra });
const sub = (extra: Partial<SubscriptionRecord> = {}): SubscriptionRecord => ({ ownerId: 'o', planKey: 'pro_monthly', status: 'active', trialEndsAt: null, currentPeriodEnd: new Date(NOW + 86_400_000).toISOString(),
  provider: 'manual', providerLabel: null, providerRef: null, priceSnapshotRs: 2500, discountCode: null, activeClubId: null, cancelledAt: null, trialUsed: false, createdAt: new Date(NOW - 86_400_000 * 40).toISOString(), ...extra });

test('a code is normalised and its numbers are checked', () => {
  assert.equal(normalizeCode(' founder 50 '), 'FOUNDER50');
  assert.deepEqual(validateDiscount({ code: 'refer1', percentOff: 99, periods: 1, maxUses: null }), { code: 'REFER1', percentOff: 99, periods: 1, maxUses: null, active: true });
  assert.equal(validateDiscount({ code: 'ABC', percentOff: 10, periods: 24, maxUses: '' }).maxUses, null);
  for (const bad of [{ code: 'AB', percentOff: 10, periods: 1 }, { code: 'has-dash', percentOff: 10, periods: 1 }, { code: 'ABC', percentOff: 0, periods: 1 }, { code: 'ABC', percentOff: 100, periods: 1 }, { code: 'ABC', percentOff: 101, periods: 1 },
    { code: 'ABC', percentOff: 10.5, periods: 1 }, { code: 'ABC', percentOff: 10, periods: 25 }, { code: 'ABC', percentOff: 10, periods: 1, maxUses: 0 }, { code: 'ABC', percentOff: '10', periods: 1 }, null]) {
    assert.throws(() => validateDiscount(bad), (error: unknown) => error instanceof ProError && /INVALID/.test((error as ProError).code), JSON.stringify(bad));
  }
});

test('the amount due drops while the code covers payments and returns to the plan price after', () => {
  assert.equal(amountDue(sub()), 2500);
  assert.equal(amountDue(sub({ discountPercent: 50, discountPeriodsLeft: 2 })), 1250);
  assert.equal(amountDue(sub({ discountPercent: 99, discountPeriodsLeft: 1 })), 25, 'A payment can never be Rs 0, because Rs 0 cannot be recorded');
  assert.equal(amountDue(sub({ discountPercent: 50, discountPeriodsLeft: 0 })), 2500);
  assert.equal(amountDue(sub({ priceSnapshotRs: 25000, discountPercent: 33, discountPeriodsLeft: 1 })), 16750);
  assert.equal(amountDue(null, 999), 999);
  assert.equal(discountNote(sub({ discountPercent: 50, discountPeriodsLeft: 2 })), '50% off, 2 payments left');
  assert.equal(discountNote(sub({ discountPercent: 50, discountPeriodsLeft: 1 })), '50% off, 1 payment left');
  assert.equal(discountNote(sub()), null);
});

test('each recorded payment uses up one covered payment, and an owner with no discount is left alone', () => {
  const plan = DEFAULT_PLANS.find(p => p.key === 'pro_monthly')!;
  const pay = (existing: SubscriptionRecord | null) => applyManualPayment('o', existing, plan, { receivedAt: NOW, methodLabel: 'JazzCash' });
  const first = pay(sub({ discountCode: 'FOUNDER50', discountPercent: 50, discountPeriodsLeft: 2 }));
  assert.deepEqual([first.discountPercent, first.discountPeriodsLeft], [50, 1]);
  const second = pay(first);
  assert.deepEqual([second.discountPercent, second.discountPeriodsLeft], [0, 0], 'The last covered payment clears the percentage');
  assert.equal(second.discountCode, 'FOUNDER50', 'The code stays on record so it cannot be used twice');
  assert.equal(second.priceSnapshotRs, 2500);
  assert.ok(!('discountPeriodsLeft' in pay(sub())), 'A subscription that never had a discount gains no discount fields');
  assert.deepEqual(afterPayment(null), {});
});

test('redeeming checks the code, the plan and any discount already running; refusals do not reveal which codes exist', () => {
  assert.equal(checkRedeem(code(), sub()).code, 'FOUNDER50');
  refused(() => checkRedeem(null, sub()), 'CODE_NOT_VALID');
  refused(() => checkRedeem(code({ active: false }), sub()), 'CODE_NOT_VALID');
  refused(() => checkRedeem(code({ used: 20 }), sub()), 'CODE_NOT_VALID');
  assert.equal(checkRedeem(code({ maxUses: null, used: 9999 }), sub()).code, 'FOUNDER50');
  refused(() => checkRedeem(code(), null), 'NO_PLAN');
  refused(() => checkRedeem(code(), sub({ planKey: 'free' })), 'NO_PLAN');
  refused(() => checkRedeem(code(), sub({ discountPercent: 50, discountPeriodsLeft: 1, discountCode: 'OTHER' })), 'DISCOUNT_ACTIVE');
  refused(() => checkRedeem(code(), sub({ discountCode: 'FOUNDER50' })), 'CODE_ALREADY_USED');
});

test('resubscribing keeps a discount the owner already applied', async () => {
  const store = new InMemoryProStore();
  store.subs.set('o', sub({ status: 'expired', discountCode: 'FOUNDER50', discountPercent: 50, discountPeriodsLeft: 2 }));
  await subscribe({ store, provider: new StubProvider(), now: () => NOW }, 'o', { planKey: 'pro_yearly' });
  const saved = (await store.subscription('o'))!;
  assert.deepEqual([saved.planKey, saved.discountCode, saved.discountPercent, saved.discountPeriodsLeft], ['pro_yearly', 'FOUNDER50', 50, 2]);
});

test('descriptions read plainly', () => {
  assert.equal(describeDiscount({ percentOff: 50, periods: 3 }), '50% off the next 3 payments');
  assert.equal(describeDiscount({ percentOff: 25, periods: 1 }), '25% off the next payment');
  assert.equal(usedText({ used: 6, maxUses: 20 }), '6 of 20');
  assert.equal(usedText({ used: 9, maxUses: null }), '9');
});
