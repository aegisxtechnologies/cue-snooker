import test from 'node:test';
import assert from 'node:assert/strict';
import { applyEvent, emptyState, type Event, type Operation, type State } from '../src/core/club-sync';
import {
  WebEditError, addTableOperation, durationsOperation, editFailureStatus, isWebDevice, mergeRates, removeTableOperation,
  reorderTablesOperation, updateTableOperation, webDeviceId, webLogRows, webSessions, webTables, webTodayLogs,
} from '../src/core/web-club-view';

const owner = 'owner-1234';
const web = webDeviceId(owner);
const phone = 'phone-device-1';
const rates = { '6 Ball': 100, '10 Ball': 140, 'Full Frame': 250, Century: 450 };
const now = Date.parse('2026-12-23T15:00:00+05:00');

let counter = 0;
/** What the website does: an online event from the web device, applied by the shared sync rules. */
function run(state: State, operation: Operation, at = now): State {
  const event: Event = { id: 'e' + ++counter, deviceId: web, baseRevision: counter, occurredAt: new Date(at).toISOString(), offline: false, operation };
  return applyEvent(state, event, web);
}
function club(): State {
  const state = emptyState();
  state.tables = [
    { id: 't2', name: 'Table 10', rates: { ...rates }, ownerDeviceId: phone },
    { id: 't1', name: 'Table 2', rates: { ...rates }, ownerDeviceId: phone },
  ];
  return state;
}

test('the web device id is recognisable and valid for the sync rules', () => {
  assert.equal(web, 'web-owner-1234');
  assert.ok(isWebDevice(web));
  assert.ok(!isWebDevice(phone));
});

test('tables come back in the order the club keeps them, with their rates', () => {
  assert.deepEqual(webTables(club()).map(t => t.name), ['Table 10', 'Table 2']);
  assert.equal(webTables(club())[1].rates['10 Ball'], 140);
});

test('reordering puts the listed tables first, keeps the rest in place, and never loses or duplicates one', () => {
  const three = club();
  three.tables.push({ id: 't3', name: 'Table 3', rates: { ...rates }, ownerDeviceId: phone });
  const names = (state: State) => webTables(state).map(t => t.id);
  assert.deepEqual(names(run(three, reorderTablesOperation(three, ['t1', 't3', 't2']))), ['t1', 't3', 't2']);
  // Only some tables listed: those come first in the given order, the others follow as they were.
  assert.deepEqual(names(run(three, reorderTablesOperation(three, ['t3']))), ['t3', 't2', 't1']);
  // An id twice, or one that is not a table, changes nothing it should not.
  assert.deepEqual(names(run(three, reorderTablesOperation(three, ['t1', 't1', 'nope']))), ['t1', 't2', 't3']);
  assert.throws(() => reorderTablesOperation(three, ['nope']), WebEditError);
  assert.throws(() => reorderTablesOperation(three, 'not a list'), WebEditError);
  assert.throws(() => reorderTablesOperation(three, [1, 2]), WebEditError);
});

test('the website can start, log and stop a table that a phone owns, because it is always online', () => {
  let state = run(club(), { kind: 'start', tableId: 't1', sessionId: 's1', gameType: '10 Ball' });
  assert.equal(webSessions(state).length, 1);
  assert.equal(webSessions(state)[0].rate, 140);
  assert.equal(webSessions(state)[0].table.name, 'Table 2');
  state = run(state, { kind: 'log', sessionId: 's1', logId: 'l1', gamesCount: 3 });
  const rows = webLogRows(state);
  assert.equal(rows.length, 1);
  assert.deepEqual([rows[0].gamesCount, rows[0].cashAmount, rows[0].tableName], [3, 420, 'Table 2']);
  assert.equal(webSessions(state).length, 0);
  state = run(state, { kind: 'start', tableId: 't2', sessionId: 's2', gameType: '6 Ball' });
  state = run(state, { kind: 'stop', sessionId: 's2' });
  assert.equal(webLogRows(state).length, 1, 'stopping without logging adds no bill');
});

test('bill rows show corrected games and discounted sales, newest first, like the phone reports', () => {
  let state = run(club(), { kind: 'start', tableId: 't1', sessionId: 's1', gameType: '10 Ball' }, now - 7200_000);
  state = run(state, { kind: 'log', sessionId: 's1', logId: 'l1', gamesCount: 3 }, now - 7000_000);
  state = run(state, { kind: 'start', tableId: 't1', sessionId: 's2', gameType: '6 Ball' }, now - 3600_000);
  state = run(state, { kind: 'log', sessionId: 's2', logId: 'l2', gamesCount: 1 }, now - 3500_000);
  state = run(state, { kind: 'finance', logId: 'l1', entryId: 'f1', action: 'discount', amount: 20, reason: 'regular customer' }, now - 3000_000);
  state = run(state, { kind: 'finance', logId: 'l1', entryId: 'f2', action: 'correct', gamesCount: 2, reason: 'miscounted' }, now - 2900_000);
  const rows = webLogRows(state);
  assert.deepEqual(rows.map(r => r.id), ['l2', 'l1']);
  assert.deepEqual([rows[1].gamesCount, rows[1].cashAmount], [2, 2 * 140 - 20]);
});

test('today means the club day in Karachi, not the server clock', () => {
  let state = run(club(), { kind: 'start', tableId: 't1', sessionId: 's1', gameType: '6 Ball' }, Date.parse('2026-12-22T23:50:00+05:00'));
  state = run(state, { kind: 'log', sessionId: 's1', logId: 'old', gamesCount: 1 }, Date.parse('2026-12-22T23:55:00+05:00'));
  state = run(state, { kind: 'start', tableId: 't1', sessionId: 's2', gameType: '6 Ball' }, Date.parse('2026-12-23T00:05:00+05:00'));
  state = run(state, { kind: 'log', sessionId: 's2', logId: 'new', gamesCount: 2 }, Date.parse('2026-12-23T00:10:00+05:00'));
  assert.deepEqual(webTodayLogs(state, now).map(l => [l.id, l.sessionId]), [['new', 's2']]);
});

test('a table added on the website is held by the website, and the phone it is handed to can then control it offline', () => {
  const added = run(club(), addTableOperation(club(), { id: 't3', name: ' Back Room ', rates: { Century: 500 }, ownerDeviceId: web }));
  const table = added.tables.find(t => t.id === 't3')!;
  assert.equal(table.name, 'Back Room');
  assert.equal(table.ownerDeviceId, web);
  assert.deepEqual(table.rates, { '6 Ball': 100, '10 Ball': 140, 'Full Frame': 250, Century: 500 }, 'unnamed game types get the usual prices');
  const handed = run(added, { kind: 'handover', tableId: 't3', nextDeviceId: phone });
  assert.equal(handed.tables.find(t => t.id === 't3')!.ownerDeviceId, phone);
  assert.equal(handed.tables.length, 3);
});

test('editing a table keeps who holds it, and changes only what was sent', () => {
  const edited = run(club(), updateTableOperation(club(), { id: 't1', name: 'VIP', rates: { '6 Ball': 120 } }));
  const table = edited.tables.find(t => t.id === 't1')!;
  assert.deepEqual([table.name, table.ownerDeviceId, table.rates['6 Ball'], table.rates.Century], ['VIP', phone, 120, 450]);
  const renamed = run(club(), updateTableOperation(club(), { id: 't1', name: 'Only name' }));
  assert.equal(renamed.tables.find(t => t.id === 't1')!.rates['10 Ball'], 140);
  assert.throws(() => updateTableOperation(club(), { id: 'missing', name: 'x' }), (e: unknown) => e instanceof WebEditError && e.status === 404);
});

test('removing a table, and the shared rule that settings wait for running games to stop', () => {
  assert.deepEqual(run(club(), removeTableOperation(club(), 't1')).tables.map(t => t.id), ['t2']);
  const running = run(club(), { kind: 'start', tableId: 't1', sessionId: 's1', gameType: '6 Ball' });
  assert.throws(() => run(running, updateTableOperation(running, { id: 't2', name: 'x' })), /Stop sessions/);
  assert.equal(editFailureStatus('Stop sessions before changing settings'), 409);
});

test('timer lengths are club-wide and validated', () => {
  const state = run(club(), durationsOperation(club(), { '10 Ball': 900 }));
  assert.equal(state.durations['10 Ball'], 900);
  assert.equal(state.durations['6 Ball'], 420);
  assert.throws(() => durationsOperation(club(), { '10 Ball': 5 }), /1 minute to 24 hours/);
  assert.throws(() => durationsOperation(club(), { 'Snap': 600 }), /Unknown game type/);
  assert.throws(() => durationsOperation(club(), null), WebEditError);
});

test('rates are whole numbers for known games only', () => {
  assert.deepEqual(mergeRates(undefined), rates);
  assert.throws(() => mergeRates({ '6 Ball': -1 }), WebEditError);
  assert.throws(() => mergeRates({ '6 Ball': 1.5 }), WebEditError);
  assert.throws(() => mergeRates({ Nine: 100 }), WebEditError);
  assert.throws(() => mergeRates([]), WebEditError);
  assert.throws(() => addTableOperation(club(), { id: 'x', name: '   ', ownerDeviceId: web }), /1 to 60 characters/);
});

test('refused operations map to the statuses the web screens already handle', () => {
  assert.equal(editFailureStatus('Table already running or invalid session'), 409);
  assert.equal(editFailureStatus('Session no longer active'), 409);
  assert.equal(editFailureStatus('Invalid or duplicate game log'), 409);
  assert.equal(editFailureStatus('Durations must be 1 minute to 24 hours'), 400);
});

test('a table that came from a phone with a missing price does not block editing another table', () => {
  const state = club();
  delete (state.tables[0].rates as Record<string, number>)['Full Frame'];
  const edited = run(state, updateTableOperation(state, { id: 't2', name: 'Renamed' }));
  assert.equal(edited.tables.find(t => t.id === 't2')!.name, 'Renamed');
  assert.equal(edited.tables.find(t => t.id === 't2')!.rates['Full Frame'], 250);
  assert.equal(edited.tables.find(t => t.id === 't1')!.rates.Century, 450, 'untouched prices stay');
});

test('today\'s bills are priced from today\'s rows only', () => {
  let state = run(club(), { kind: 'start', tableId: 't1', sessionId: 's1', gameType: '6 Ball' }, now - 3600_000);
  state = run(state, { kind: 'log', sessionId: 's1', logId: 'l1', gamesCount: 2 }, now - 3500_000);
  const logs = webTodayLogs({ ...state, logs: [...state.logs, { ...state.logs[0], id: 'broken-old', timestamp: '2020-01-01T00:00:00.000Z', gamesCount: 0 }] }, now);
  assert.deepEqual(logs.map(l => l.id), ['l1'], 'an old malformed row is never priced for the board');
});
