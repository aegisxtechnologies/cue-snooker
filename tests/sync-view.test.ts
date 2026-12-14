import assert from 'node:assert/strict';
import test from 'node:test';
import { applyEvent, emptyState, type Event, type Operation, type State, type Table } from '../src/core/club-sync';
import { agoLabel, clockTime, describeChange, explainConflicts, waitingChanges } from '../src/core/sync-view';

const DEVICE = 'phone-a';
const rates = (n: number): Record<string, number> => ({ '6 Ball': n, '10 Ball': n + 10, 'Full Frame': 300, Century: 500 });
const table = (id: string, name: string, n = 100, owner = DEVICE): Table => ({ id, name, ownerDeviceId: owner, rates: rates(n) });
let seq = 0;
const event = (operation: Operation, at = '2027-01-17T13:30:00.000Z', deviceId = DEVICE): Event => ({ id: 'e-' + ++seq, deviceId, baseRevision: 0, occurredAt: at, offline: true, operation });
const settings = (tables: Table[], state = emptyState()): Operation => ({ kind: 'settings', tables, durations: state.durations });
const plain = (text: string) => text.replace(/\s/g, ' ');

test('agoLabel speaks in minutes, hours, yesterday and dates, and says never for nothing', () => {
  const now = Date.parse('2027-01-17T12:00:00Z');
  assert.equal(agoLabel(null, now), 'never');
  assert.equal(agoLabel('2027-01-17T11:59:40Z', now), 'just now');
  assert.equal(agoLabel('2027-01-17T11:59:00Z', now), '1 minute ago');
  assert.equal(agoLabel('2027-01-17T11:58:00Z', now), '2 minutes ago');
  assert.equal(agoLabel('2027-01-17T10:00:00Z', now), '2 hours ago');
  assert.match(plain(agoLabel('2027-01-16T18:40:00Z', now)), /^yesterday, 11:40 PM$/);
  assert.match(plain(agoLabel('2027-01-10T18:40:00Z', now)), /^10 Jan, 11:40 PM$/);
  assert.match(plain(clockTime('2027-01-17T13:30:00Z')), /^6:30 PM$/);
});

test('describeChange names every kind of saved change the way the offline mockup does', () => {
  let state: State = emptyState();
  const log: Event[] = [];
  const add = (operation: Operation, at?: string) => { const e = event(operation, at); state = applyEvent(state, e, DEVICE); log.push(e); };
  add(settings([table('t1', 'Table 1'), table('t3', 'Table 3'), table('t4', 'Table 4')]));
  add({ kind: 'start', tableId: 't3', sessionId: 's3', gameType: '6 Ball' });
  add({ kind: 'start', tableId: 't4', sessionId: 's4', gameType: '6 Ball' });
  add({ kind: 'log', sessionId: 's4', logId: 'l4', gamesCount: 2, paidAmount: 0 });
  add({ kind: 'finance', logId: 'l4', entryId: 'f1', action: 'collect', amount: 150, reason: '' });
  add({ kind: 'start', tableId: 't1', sessionId: 's1', gameType: '10 Ball' });
  add({ kind: 'stop', sessionId: 's1' });
  assert.deepEqual(waitingChanges(log, state).map(w => w.label), [
    'Club settings changed', 'Table 3 started', 'Table 4 started', 'Table 4 logged 2 games', 'Payment collected, Rs 150', 'Table 1 started', 'Table 1 stopped',
  ]);
  assert.equal(describeChange(event({ kind: 'log', sessionId: 's4', logId: 'x', gamesCount: 1 }), state), 'Table 4 logged 1 game');
  assert.equal(describeChange(event({ kind: 'finance', logId: 'l4', entryId: 'f2', action: 'refund', amount: 50 }), state), 'Refund, Rs 50');
  assert.equal(describeChange(event({ kind: 'handover', tableId: 't4', nextDeviceId: 'b' }), state), 'Table 4 handed over');
});

// Two phones start from the same base. This phone sets Table 4's 10 Ball rate to Rs 150, the other one to Rs 170.
const base = () => ({ tables: [table('t4', 'Table 4', 100, 'tablet'), table('t5', 'Table 5', 120, 'tablet')], durations: emptyState().durations });
const serverWith = (edit: (t: Table[]) => void): State => { const s = emptyState(); s.tables = base().tables.map(t => structuredClone(t)); edit(s.tables); return s; };

test('a rate both phones changed is one thing to review, with both values', () => {
  const server = serverWith(t => { t[0].rates['10 Ball'] = 170; });
  const mine = base().tables.map(t => structuredClone(t)); mine[0].rates['10 Ball'] = 150;
  const e = event(settings(mine), '2027-01-17T13:10:00Z', 'tablet');
  const result = explainConflicts({ pending: [e], local: server, server, applied: [], deviceId: 'tablet', base: base() });
  assert.equal(result.items.length, 1);
  const [item] = result.items;
  assert.equal(item.title, 'Table 4 rate');
  assert.equal(item.detailTitle, 'Table 4 · 10 Ball rate');
  assert.equal(item.thisPhone, 'Rs 150'); assert.equal(item.server, 'Rs 170');
  assert.equal(item.retryProblem, null);
  assert.equal(result.automatic, 0);
});

test('a value only this phone changed is not a conflict', () => {
  const server = serverWith(() => undefined);
  const mine = base().tables.map(t => structuredClone(t)); mine[0].rates['10 Ball'] = 150;
  const result = explainConflicts({ pending: [event(settings(mine), undefined, 'tablet')], local: server, server, applied: [], deviceId: 'tablet', base: base() });
  assert.equal(result.items.length, 0);
  assert.equal(result.automatic, 1);
});

test('keeping a stale settings change would put an old value back over the other phone, so it is listed', () => {
  const server = serverWith(t => { t[1].rates['6 Ball'] = 180; });
  const mine = base().tables.map(t => structuredClone(t)); mine[0].rates['10 Ball'] = 150;
  const result = explainConflicts({ pending: [event(settings(mine), undefined, 'tablet')], local: server, server, applied: [], deviceId: 'tablet', base: base() });
  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].title, 'Table 5 rate');
  assert.deepEqual(result.items[0].diffs.map(d => [d.label, d.thisPhone, d.server]), [['Table 5 · 6 Ball rate', 'Rs 120', 'Rs 180']]);
});

test('without a saved base every difference is shown', () => {
  const server = serverWith(t => { t[0].rates['10 Ball'] = 170; });
  const mine = base().tables.map(t => structuredClone(t)); mine[0].rates['10 Ball'] = 150;
  const result = explainConflicts({ pending: [event(settings(mine), undefined, 'tablet')], local: server, server, applied: [], deviceId: 'tablet' });
  assert.equal(result.items.length, 1);
});

test('a change the server already has is not counted again, and one that cannot be retried says why', () => {
  const server = serverWith(() => undefined);
  const done = event(settings(base().tables), undefined, 'tablet');
  const orphan = event({ kind: 'stop', sessionId: 'gone' }, undefined, 'tablet');
  const result = explainConflicts({ pending: [done, orphan], local: server, server, applied: [done.id], deviceId: 'tablet', base: base() });
  assert.equal(result.alreadyApplied, 1);
  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].eventId, orphan.id);
  assert.match(result.items[0].retryProblem ?? '', /no longer active/);
  assert.equal(result.items[0].server, 'Not running');
});

test('the summary line counts bills, tables and rates after kept changes are applied', () => {
  const server = serverWith(() => undefined);
  const start = event({ kind: 'start', tableId: 't4', sessionId: 's9', gameType: '6 Ball', rate: 100, duration: 420 }, undefined, 'tablet');
  const stop = event({ kind: 'log', sessionId: 's9', logId: 'l9', gamesCount: 2 }, undefined, 'tablet');
  const result = explainConflicts({ pending: [start, stop], local: server, server, applied: [], deviceId: 'tablet', base: base() });
  assert.equal(result.items.length, 0);
  assert.equal(result.automatic, 2);
  assert.equal(result.matches, '1 bill · 2 tables · 4 rates');
});
