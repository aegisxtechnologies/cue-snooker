import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bill, reportCsv, clubDay } from '../src/core/accounting';
import { applyEvent, emptyState, type Event, type Operation, type State } from '../src/core/club-sync';
import { WebEditError } from '../src/core/web-club-view';
import {
  csvName, customRangeProblem, financeOperation, paidNowFrom, rangeText, reportText, resolvePick, rupees, whatsAppLink,
} from '../src/core/web-books';

const DEVICE = 'web-owner-1';
const T0 = '2026-12-20T10:00:00.000Z';
const clubWithBill = (initialPaid?: number): State => ({
  ...emptyState(),
  tables: [{ id: 't1', name: 'Table 1', rates: { '6 Ball': 100, '10 Ball': 140, 'Full Frame': 250, Century: 450 }, ownerDeviceId: DEVICE }],
  logs: [{ id: 'log1', sessionId: 's1', tableId: 't1', tableName: 'Table 1', gameType: '6 Ball', gamesCount: 3, cashAmount: 300, rate: 100, ...(initialPaid === undefined ? {} : { initialPaid }), timestamp: T0 }],
});
const apply = (state: State, operation: Operation, at = '2026-12-20T12:00:00.000Z') => {
  const event: Event = { id: 'e-' + Math.random().toString(36).slice(2), deviceId: DEVICE, baseRevision: 1, occurredAt: at, offline: false, operation };
  return applyEvent(state, event, DEVICE);
};
const refused = (run: () => unknown, pattern: RegExp) => assert.throws(run, error => pattern.test((error as Error).message));

test('a payment, refund, discount and correction become the operations a phone would send, and the shared rules accept them', () => {
  let state = clubWithBill(100);                       // Rs 300 bill, Rs 100 paid up front
  assert.equal(bill(state.logs[0], state.ledger).due, 200);

  state = apply(state, financeOperation(state, { entryId: 'c1', logId: 'log1', action: 'collect', amount: 150 }));
  assert.equal(bill(state.logs[0], state.ledger).due, 50);

  state = apply(state, financeOperation(state, { entryId: 'd1', logId: 'log1', action: 'discount', amount: 50, reason: 'Regular customer' }));
  const afterDiscount = bill(state.logs[0], state.ledger);
  assert.equal(afterDiscount.sales, 250);
  assert.equal(afterDiscount.due, 0);

  state = apply(state, financeOperation(state, { entryId: 'r1', logId: 'log1', action: 'refund', amount: 20, reason: 'Table fault' }));
  assert.equal(bill(state.logs[0], state.ledger).refunded, 20);

  state = apply(state, financeOperation(state, { entryId: 'k1', logId: 'log1', action: 'correct', gamesCount: 2, reason: 'Miscounted games' }));
  const corrected = bill(state.logs[0], state.ledger);
  assert.equal(corrected.games, 2);
  assert.equal(corrected.gross, 200);
  assert.equal(state.ledger?.length, 4);
});

test('a collection needs no reason, anything else does, and a reason is trimmed', () => {
  const state = clubWithBill(0);
  assert.deepEqual(financeOperation(state, { entryId: 'e', logId: 'log1', action: 'collect', amount: 10 }), { kind: 'finance', logId: 'log1', entryId: 'e', action: 'collect', amount: 10, reason: '' });
  assert.throws(() => financeOperation(state, { entryId: 'e', logId: 'log1', action: 'refund', amount: 10, reason: 'ok' }), WebEditError);
  assert.throws(() => financeOperation(state, { entryId: 'e', logId: 'log1', action: 'discount', amount: 10 }), /reason/);
  const op = financeOperation(state, { entryId: 'e', logId: 'log1', action: 'discount', amount: 10, reason: '  Owner approved  ' });
  assert.equal(op.kind === 'finance' && op.reason, 'Owner approved');
  assert.throws(() => financeOperation(state, { entryId: 'e', logId: 'log1', action: 'discount', amount: 10, reason: 'x'.repeat(301) }), /300/);
});

test('bad bill actions are refused before they reach the ledger', () => {
  const state = clubWithBill(0);
  const base = { entryId: 'e', logId: 'log1', reason: 'because' };
  assert.throws(() => financeOperation(state, { ...base, logId: 'nope', action: 'collect', amount: 5 }), error => error instanceof WebEditError && error.status === 404);
  assert.throws(() => financeOperation(state, { ...base, action: 'steal', amount: 5 }), /Unknown/);
  for (const amount of [1.5, -1, '5', NaN, Infinity, undefined, 1e12]) assert.throws(() => financeOperation(state, { ...base, action: 'refund', amount }), /whole PKR/);
  for (const gamesCount of [-1, 1001, 1.5, '2', undefined]) assert.throws(() => financeOperation(state, { ...base, action: 'correct', gamesCount }), /0 to 1000/);
});

test('the shared rules still stop an over-collection, an over-refund and an over-discount', () => {
  const state = clubWithBill(100);                      // Rs 200 unpaid, Rs 100 paid
  refused(() => apply(state, financeOperation(state, { entryId: 'x', logId: 'log1', action: 'collect', amount: 201 })), /exceeds the unpaid/);
  refused(() => apply(state, financeOperation(state, { entryId: 'x', logId: 'log1', action: 'refund', amount: 101, reason: 'too much' })), /exceeds recorded/);
  refused(() => apply(state, financeOperation(state, { entryId: 'x', logId: 'log1', action: 'discount', amount: 301, reason: 'too much' })), /exceeds the charge/);
  refused(() => apply(state, financeOperation(state, { entryId: 'x', logId: 'log1', action: 'collect', amount: 5 }), '2026-12-19T00:00:00.000Z'), /Accounting time/);
});

test('a part-paid log leaves the rest to collect, and the amount cannot exceed the charge', () => {
  const state: State = { ...clubWithBill(), logs: [], sessions: [{ id: 's9', tableId: 't1', gameType: '6 Ball', startedAt: T0, rate: 100, duration: 420 }] };
  const logged = apply(state, { kind: 'log', sessionId: 's9', logId: 'l9', gamesCount: 2, paidAmount: 50 });
  const b = bill(logged.logs[0], logged.ledger);
  assert.equal(b.sales, 200);
  assert.equal(b.cash, 50);
  assert.equal(b.due, 150);
  refused(() => apply(state, { kind: 'log', sessionId: 's9', logId: 'l9', gamesCount: 2, paidAmount: 201 }), /Payment must be/);
  // Left out, the bill counts as paid in full.
  const full = apply(state, { kind: 'log', sessionId: 's9', logId: 'l9', gamesCount: 2 });
  assert.equal(bill(full.logs[0], full.ledger).due, 0);
});

test('"Paid now" blank means paid in full, and anything else must be whole rupees within the charge', () => {
  assert.deepEqual(paidNowFrom('', 300), { ok: true, paid: undefined });
  assert.deepEqual(paidNowFrom('  ', 300), { ok: true, paid: undefined });
  assert.deepEqual(paidNowFrom('0', 300), { ok: true, paid: 0 });
  assert.deepEqual(paidNowFrom('300', 300), { ok: true, paid: 300 });
  for (const text of ['301', '1.5', '-5', 'abc', '1e3', '1234567890']) assert.equal(paidNowFrom(text, 300).ok, false, text);
});

test('the WhatsApp text and link carry exactly what the preview shows', () => {
  const text = reportText({ clubName: ' Star Club ', label: 'Mon 7 – Sun 13 Dec 2026', games: 12, sales: 1800, cash: 1500, due: 300, byTable: [{ name: 'Table 1', sales: 1800 }], byType: [{ name: '6 Ball', games: 12, sales: 1800 }] });
  assert.equal(text.split('\n')[0], '*CueCloud report*');
  assert.match(text, /Games: 12/);
  assert.match(text, /Sales: Rs 1,800/);
  assert.match(text, /Unpaid: Rs 300/);
  assert.match(text, /Table 1: Rs 1,800/);
  assert.match(text, /6 Ball: 12 games, Rs 1,800/);
  assert.equal(reportText({ clubName: '  ', label: 'x', games: 0, sales: 0, cash: 0, due: 0, byTable: [], byType: [] }).split('\n')[1], 'My club');
  const link = whatsAppLink(text);
  assert.ok(link.startsWith('https://wa.me/?text='));
  assert.equal(decodeURIComponent(link.slice('https://wa.me/?text='.length)), text);
  assert.equal(rupees(1234567), 'Rs 1,234,567');
});

test('report periods and file names follow the club calendar (Asia/Karachi)', () => {
  // 2026-12-23 is a Wednesday; at 23:30 UTC it is already Thursday the 24th in Pakistan.
  const now = Date.parse('2026-12-23T23:30:00Z');
  assert.deepEqual(resolvePick('today', [], now).first, '2026-12-24');
  const week = resolvePick('week', [], now);
  assert.equal(week.first, '2026-12-21');
  assert.equal(week.last, '2026-12-27');
  const month = resolvePick('month', [], now);
  assert.equal(month.first, '2026-12-01');
  assert.equal(month.last, '2026-12-31');
  const all = resolvePick('all', [{ timestamp: '2026-11-03T08:00:00Z' }, { timestamp: '2026-12-01T08:00:00Z' }], now);
  assert.equal(all.first, '2026-11-03');
  assert.equal(all.start, -Infinity);
  assert.equal(csvName('week', week.first, week.last), 'cuecloud-21-27-dec.csv');
  assert.equal(csvName('today', '2026-12-24', '2026-12-24'), 'cuecloud-24-dec.csv');
  assert.equal(csvName('month', '2026-11-30', '2026-12-06'), 'cuecloud-30-nov-6-dec.csv');
  assert.equal(csvName('all', '', ''), 'cuecloud-all-time.csv');
  assert.equal(rangeText('2026-12-21', '2026-12-27'), 'Mon 21 – Sun 27 Dec');
});

test('a custom range covers whole club days, and bad ranges are refused', () => {
  const now = Date.parse('2026-12-23T23:30:00Z');            // already Thursday 24 Dec in Pakistan
  const range = resolvePick('custom', [], now, { from: '2026-12-10', to: '2026-12-12' });
  assert.equal(range.first, '2026-12-10');
  assert.equal(range.last, '2026-12-12');
  assert.equal(range.end - range.start, 3 * 86400000);
  assert.equal(csvName('custom', range.first, range.last), 'cuecloud-10-12-dec.csv');
  assert.equal(customRangeProblem({ from: '2026-12-10', to: '2026-12-12' }, now), '');
  assert.match(customRangeProblem({ from: '2026-12-12', to: '2026-12-10' }, now), /start day/);
  assert.match(customRangeProblem({ from: '2026-12-10', to: '2026-12-25' }, now), /up to today/);
  assert.match(customRangeProblem({ from: '', to: '2026-12-10' }, now), /Pick a start/);
  // A range that is not valid falls back to today instead of showing nothing or everything.
  assert.equal(resolvePick('custom', [], now, { from: '2026-12-30', to: '2026-12-01' }).first, '2026-12-24');
});

test('the CSV the website exports has the bills, the corrections and the spreadsheet-injection guard', () => {
  let state = clubWithBill(300);
  state.logs[0].tableName = '=HYPERLINK("x")';
  state = apply(state, financeOperation(state, { entryId: 'r1', logId: 'log1', action: 'refund', amount: 50, reason: '+cmd' }));
  const csv = reportCsv(state, -Infinity, Infinity, Date.parse('2026-12-21T00:00:00Z'));
  assert.ok(csv.startsWith('﻿"Cue club report"'));
  assert.match(csv, /"'=HYPERLINK/);
  assert.match(csv, /"refund"/);
  assert.match(csv, /"'\+cmd"/);
  assert.equal(csv.split('\r\n').filter(line => line.startsWith('"log1') || line.includes('"log1"')).length, 2);
  assert.equal(clubDay(T0), '2026-12-20');
});
