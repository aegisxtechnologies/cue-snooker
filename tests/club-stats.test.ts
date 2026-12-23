import assert from 'node:assert/strict';
import test from 'node:test';
import { accountingReport, clubDay, dayStart, type LedgerEntry } from '../src/core/accounting';
import { billsByDay, clubStats, currentStats, salesToday, STATS_DAYS } from '../src/core/club-stats';
import { emptyState, type State } from '../src/core/club-sync';

const DAY = 86_400_000, HOUR = 3_600_000;
const NOW = Date.parse('2026-12-14T10:00:00Z');
const at = (days: number, hours = 0) => new Date(NOW + days * DAY + hours * HOUR).toISOString();

const log = (id: string, timestamp: string, games = 1, rate = 100) => ({
  id, sessionId: 's' + id, tableId: 't1', tableName: 'Table 1', gameType: '6 Ball', gamesCount: games, cashAmount: games * rate, rate, initialPaid: 0, timestamp,
}) as State['logs'][number];
const entry = (id: string, logId: string, action: LedgerEntry['action'], timestamp: string, more: Partial<LedgerEntry> = {}): LedgerEntry =>
  ({ id, logId, action, reason: 'test', timestamp, deviceId: 'd1', ...more });

const club = (): State => ({
  ...emptyState(), tables: [{ id: 't1' } as never, { id: 't2' } as never, { id: 't3' } as never],
  logs: [log('old', at(-3)), log('today', at(0, -2), 2), log('yesterday', at(-1)), log('ancient', at(-40), 5), log('later', at(0, -1))],
  ledger: [
    entry('e1', 'today', 'discount', at(0, -2), { amount: 50 }),
    entry('e2', 'old', 'correct', at(0, -3), { gamesCount: 3 }), // an old bill corrected today counts in today's sales
    entry('e3', 'old', 'collect', at(0, -3), { amount: 300 }), // money collected is not sales
    entry('e4', 'ancient', 'discount', at(-39), { amount: 100 }),
  ],
});

test("today's sales from the saved figures match the accounting report over the full history", () => {
  const state = club(), today = dayStart(clubDay(NOW));
  const expected = accountingReport(state, today, today + DAY, NOW).sales;
  assert.equal(expected, 200 - 50 + 200 + 100, 'fixture sanity: two bills today, a discount, and a correction worth 200');
  assert.equal(salesToday(clubStats(state, 4, NOW - HOUR), NOW), expected);
});

test('bills per day match counting every bill, for every window up to the kept days, even days after the figures were made', () => {
  const state = club();
  const count = (date: string) => state.logs.filter(l => clubDay(l.timestamp) === date).length;
  for (const readLater of [0, 3 * DAY, 6 * DAY]) {
    const stats = clubStats(state, 1, NOW), now = NOW + readLater;
    for (const days of [1, 7, STATS_DAYS]) {
      const series = billsByDay(stats, days, now);
      assert.equal(series.length, days);
      assert.deepEqual(series.map(row => row.bills), series.map(row => count(row.date)), `window ${days} read ${readLater / DAY} days later`);
    }
  }
});

test('figures keep the table and bill counts and the latest bill, whatever order bills are stored in', () => {
  const stats = clubStats(club(), 9, NOW);
  assert.deepEqual([stats.revision, stats.tables, stats.bills, stats.lastBillAt], [9, 3, 5, at(0, -1)]);
  assert.ok(Object.keys(stats.days).every(day => Date.parse(day + 'T00:00:00+05:00') >= dayStart(clubDay(NOW)) - (STATS_DAYS - 1) * DAY), 'old days are not kept');
  const none = clubStats(emptyState(), 0, NOW);
  assert.deepEqual([none.bills, none.lastBillAt, none.days, salesToday(none, NOW)], [0, null, {}, 0]);
});

test('saved figures are used only for the revision they came from', () => {
  const stats = clubStats(club(), 7, NOW);
  const stored = JSON.parse(JSON.stringify(stats));
  assert.deepEqual(currentStats(stored, 7), stats);
  assert.equal(currentStats(stored, 8), null, 'a newer sync or a restore makes them stale');
  assert.equal(currentStats(null, 0), null);
  assert.equal(currentStats({ revision: 0 }, 0), null, 'malformed figures are ignored');
});
