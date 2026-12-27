import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { LedgerEntry } from '../src/core/accounting';
import { discountSteps } from '../src/core/ledger-view';

const entry = (id: string, logId: string, action: LedgerEntry['action'], amount: number): LedgerEntry =>
  ({ id, logId, action, amount, reason: 'x', timestamp: '2026-12-27T10:00:00Z', deviceId: 'phone-1' });

test('each discount row shows what it added, though the ledger keeps the running total', () => {
  // Found on the emulator: Rs 50 off, then Rs 20 more, showed "− Rs 50" and "− Rs 70".
  const steps = discountSteps([entry('a', 'bill-1', 'discount', 50), entry('c', 'bill-1', 'collect', 100), entry('b', 'bill-1', 'discount', 70)]);
  assert.equal(steps.get('a'), 50);
  assert.equal(steps.get('b'), 20);
  assert.equal(steps.has('c'), false, 'only discount rows');
});

test('bills are counted apart, and lowering a discount shows as taken back', () => {
  const steps = discountSteps([entry('a', 'bill-1', 'discount', 50), entry('x', 'bill-2', 'discount', 30), entry('b', 'bill-1', 'discount', 40)]);
  assert.equal(steps.get('x'), 30);
  assert.equal(steps.get('b'), -10);
});
