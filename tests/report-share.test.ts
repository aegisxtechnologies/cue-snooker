import test from 'node:test';
import assert from 'node:assert/strict';
import { applyEvent, emptyState, type Event, type Operation } from '../src/core/club-sync';
import { accountingReport, dayStart } from '../src/core/accounting';
import { rangeLabel, reportShareText } from '../src/core/report-share';

const actor = 'device-a'; let seq = 0;
const ev = (operation: Operation, time: string): Event => ({ id: 'share-' + (++seq), deviceId: actor, baseRevision: 0, occurredAt: time, offline: false, operation });
const rates = { '6 Ball': 100, '10 Ball': 140, 'Full Frame': 250, Century: 450 };

function club() {
  let s = emptyState();
  s = applyEvent(s, ev({ kind: 'settings', tables: [{ id: 't1', name: 'Table 1', ownerDeviceId: actor, rates }, { id: 't2', name: 'Table 2', ownerDeviceId: actor, rates }], durations: s.durations }, '2026-12-13T05:00:00Z'), actor);
  s = applyEvent(s, ev({ kind: 'start', tableId: 't1', sessionId: 's1', gameType: '6 Ball' }, '2026-12-13T06:00:00Z'), actor);
  s = applyEvent(s, ev({ kind: 'log', sessionId: 's1', logId: 'l1', gamesCount: 3 }, '2026-12-13T06:30:00Z'), actor);
  s = applyEvent(s, ev({ kind: 'start', tableId: 't2', sessionId: 's2', gameType: 'Full Frame' }, '2026-12-13T07:00:00Z'), actor);
  s = applyEvent(s, ev({ kind: 'log', sessionId: 's2', logId: 'l2', gamesCount: 1, paidAmount: 100 }, '2026-12-13T07:40:00Z'), actor);
  // Yesterday's game must not appear in today's report.
  s = applyEvent(s, ev({ kind: 'start', tableId: 't1', sessionId: 's0', gameType: '10 Ball' }, '2026-12-12T08:00:00Z'), actor);
  s = applyEvent(s, ev({ kind: 'log', sessionId: 's0', logId: 'l0', gamesCount: 2 }, '2026-12-12T08:30:00Z'), actor);
  return s;
}

test('WhatsApp report totals match the accounting report and only cover the chosen day', () => {
  const data = club(), start = dayStart('2026-12-13'), end = dayStart('2026-12-14'), now = Date.parse('2026-12-13T12:00:00Z');
  const text = reportShareText({ clubName: 'Abdullah Snooker', data, start, end, label: rangeLabel('2026-12-13', '2026-12-13'), now });
  const report = accountingReport(data, start, end, now);
  assert.equal(report.games, 4);
  assert.match(text, /^\*Abdullah Snooker: report\*\n13 Dec 2026\n/);
  assert.match(text, /Games: 4\n/);
  assert.match(text, /Sales: PKR 550\n/);
  assert.match(text, /Cash collected: PKR 400\n/);
  assert.match(text, /Unpaid: PKR 150\n/);
  assert.match(text, /• Table 1: 3 games · PKR 300/);
  assert.match(text, /• Table 2: 1 game · PKR 250/);
  assert.match(text, /• 6 Ball: 3\n• Full Frame: 1/);
  assert.doesNotMatch(text, /10 Ball/);
});

test('an empty period says so instead of showing zero totals', () => {
  const text = reportShareText({ clubName: '', data: club(), start: dayStart('2026-12-01'), end: dayStart('2026-12-02'), label: rangeLabel('2026-12-01', '2026-12-01'), now: Date.parse('2026-12-13T12:00:00Z') });
  assert.match(text, /^\*Snooker club: report\*/);
  assert.match(text, /No games or payments recorded in this period\./);
  assert.equal(rangeLabel('2026-12-01', '2026-12-07'), '1 Dec 2026 – 7 Dec 2026');
});
