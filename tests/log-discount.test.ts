import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bill } from '../src/core/accounting';
import { applyEvent, emptyState, type Event, type Operation, type State } from '../src/core/club-sync';

// The Log game dialog's discount: the bill is logged with what the customer actually paid, then the bill's own Discount is saved.
const DEVICE = 'phone-1';
let n = 0, at = Date.parse('2026-12-27T10:00:00Z');
const run = (state: State, operation: Operation) => {
  at += 60_000;
  const event: Event = { id: 'e' + ++n, deviceId: DEVICE, baseRevision: n, occurredAt: new Date(at).toISOString(), offline: false, operation };
  return applyEvent(state, event, DEVICE);
};
const club = (): State => ({ ...emptyState(), tables: [{ id: 't1', name: 'Table 1', rates: { '6 Ball': 100, '10 Ball': 140, 'Full Frame': 250, Century: 450 }, ownerDeviceId: DEVICE }] });
function logWithDiscount(games: number, paid: number, discount: number) {
  const sessionId = 's' + ++n, logId = 'l' + n;
  let state = run(club(), { kind: 'start', tableId: 't1', sessionId, gameType: 'Century' });
  state = run(state, { kind: 'log', sessionId, logId, gamesCount: games, paidAmount: paid });
  state = run(state, { kind: 'finance', logId, entryId: 'd' + n, action: 'discount', amount: discount, reason: 'Regular customer' });
  return bill(state.logs[0], state.ledger);
}

test('paid in full with a discount: the customer paid the discounted amount, nothing is owed either way', () => {
  const b = logWithDiscount(2, 900 - 100, 100);          // Rs 900 for two Century, Rs 100 off
  assert.deepEqual([b.sales, b.cash, b.due, b.credit], [800, 800, 0, 0]);
});

test('pay later with a discount: only the discounted amount is owed', () => {
  const b = logWithDiscount(1, 0, 50);                   // Rs 450, Rs 50 off, nothing paid now
  assert.deepEqual([b.sales, b.cash, b.due], [400, 0, 400]);
});

test('a full discount makes the game free', () => {
  const b = logWithDiscount(1, 0, 450);
  assert.deepEqual([b.sales, b.due, b.credit], [0, 0, 0]);
});
