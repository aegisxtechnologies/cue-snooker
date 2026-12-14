import test from 'node:test';
import assert from 'node:assert/strict';
import { buildOwnerReport, ownerRange, ownerReportCsv, pickOwnerClubs, type OwnerClubState } from '../src/core/owner-report';
import { emptyState, type Log } from '../src/core/club-sync';

const now = Date.parse('2026-12-14T16:00:00+05:00');
const reportRange = ownerRange(new URLSearchParams({ period: 'today' }), now);
const makeBill = (timestamp: string, received: number): Log => ({
  id: 'same-bill-id', sessionId: 'played', tableId: 'table-1', tableName: 'Table 1',
  gameType: '10 Ball', gamesCount: 2, cashAmount: 250, rate: 125, initialPaid: received, timestamp,
  loggedBy: { id: 'staff-1', name: '=Owner formula' },
});
const time = '2026-12-14T10:00:00+05:00';
function club(id: string, charge: Log): OwnerClubState {
  const state = emptyState();
  state.logs = [charge];
  return { id, name: 'Club ' + id, state, online: false, lastBackup: null, lastSync: null };
}

test('owner reports use Karachi days and validate inclusive custom dates', () => {
  assert.equal(reportRange.start, Date.parse('2026-12-13T19:00:00.000Z'));
  assert.equal(reportRange.end, Date.parse('2026-12-14T19:00:00.000Z'));
  const custom = ownerRange(new URLSearchParams({ period: 'custom', from: '2026-12-13', to: '2026-12-14' }), now);
  assert.equal(custom.end - custom.start, 2 * 86_400_000);
  assert.throws(() => ownerRange(new URLSearchParams({ period: 'custom', from: '2026-02-30', to: '2026-03-02' }), now));
  assert.throws(() => pickOwnerClubs([club('a', makeBill(time, 0))], 'another-owner-club'), { status: 404 });
});

test('the owner ledger keeps overlapping IDs isolated, includes late collections and exports the visible bill attribution', () => {
  const today = club('a', makeBill(time, 200));
  const previous = club('b', makeBill('2026-12-13T18:00:00+05:00', 0));
  previous.state.ledger = [{ id: 'pay-1', logId: 'same-bill-id', action: 'collect', amount: 100, reason: 'Late payment', timestamp: time, deviceId: 'phone' }];
  const report = buildOwnerReport([today, previous], reportRange, now);
  assert.equal(report.sales, 250);
  assert.equal(report.cash, 300);
  assert.equal(report.due, 200);
  assert.equal(report.unpaidBills, 2);
  assert.equal(report.priorSales, 250);
  assert.equal(report.series[0].sales, 250);
  assert.equal(report.bills.length, 1);
  assert.equal(report.bills[0].status, 'Part paid');
  assert.match(ownerReportCsv(report), /'\=Owner formula/);
  assert.equal(buildOwnerReport([previous], reportRange, now).bills.length, 0);
});
