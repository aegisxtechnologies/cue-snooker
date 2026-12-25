import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bill } from '../src/core/accounting';
import { answerLocally, browserDeviceId, makeBackup, readBackup, seedFromServer, type BrowserClub } from '../src/core/browser-club';
import { duesList } from '../src/core/dues';
import type { WebBooks } from '../src/core/web-books';

const T1 = '11111111-1111-4111-8111-111111111111', T2 = '22222222-2222-4222-8222-222222222222';
const deviceId = browserDeviceId('abc-123');
const context = { clubName: 'Crystal Cue', now: Date.parse('2026-12-25T12:00:00Z') };

/** A club the website had on the server: two tables, one game still running, one old bill. */
function seeded(): BrowserClub {
  const state = seedFromServer({
    tables: [{ id: T1, name: 'Table 1', rates: { '6 Ball': 100, '10 Ball': 140, 'Full Frame': 250, Century: 450 } }, { id: T2, name: 'Table 2', rates: { '6 Ball': 120 } }],
    sessions: [{ id: '33333333-3333-4333-8333-333333333333', tableId: T2, gameType: '10 Ball', startedAt: '2026-12-25T11:50:00.000Z' }],
    logs: [{ id: '44444444-4444-4444-8444-444444444444', sessionId: '55555555-5555-4555-8555-555555555555', tableId: T1, tableName: 'Table 1', gameType: '6 Ball', gamesCount: 3, cashAmount: 300, timestamp: '2026-12-24T18:00:00.000Z' }],
    durations: { '6 Ball': 480, '10 Ball': 600, 'Full Frame': 1200, Century: 1800 },
  }, deviceId);
  return { version: 1, clubId: 'club-1', deviceId, revision: 0, state, savedAt: '' };
}
/** Sends one request; a change is kept, as the browser store would. */
function send(club: BrowserClub, method: string, path: string, body?: Record<string, unknown>) {
  const answer = answerLocally(club, { method, path, body }, context);
  assert.ok(answer, `${method} ${path} is answered in the browser`);
  return { status: answer.status, body: answer.body as Record<string, unknown> & unknown[], club: answer.next ?? club };
}

test('the first copy keeps the tables, the running game, the old bills (paid in full) and the timer lengths', () => {
  const club = seeded();
  assert.deepEqual(club.state.tables.map(t => [t.name, t.ownerDeviceId]), [['Table 1', deviceId], ['Table 2', deviceId]]);
  assert.equal(club.state.tables[1].rates['10 Ball'], 140, 'a missing rate gets the usual price');
  assert.deepEqual(club.state.sessions.map(s => [s.tableId, s.gameType, s.rate]), [[T2, '10 Ball', 140]]);
  assert.equal(club.state.durations['6 Ball'], 480);
  assert.equal(bill(club.state.logs[0]).due, 0);
  assert.equal(deviceId, 'browser-abc-123');
});

test('a game is started, logged as Pay later with a customer, and shows on the board, in the books and on Dues', () => {
  let club = seeded();
  const live = send(club, 'GET', '/api/tables/live');
  assert.equal((live.body as unknown as { activeSessions: unknown[] }).activeSessions.length, 1);
  let r = send(club, 'POST', '/api/sessions', { tableId: T1, gameType: '6 Ball' }); club = r.club;
  const sessionId = (r.body as unknown as { id: string }).id;
  assert.equal(send(club, 'POST', '/api/sessions', { tableId: T1, gameType: '6 Ball' }).status, 409, 'the table is already running');
  assert.equal(send(club, 'POST', '/api/game-logs', { sessionId, gamesCount: 2, paidAmount: 0, customer: { name: '' } }).status, 400, 'a customer needs a name');
  r = send(club, 'POST', '/api/game-logs', { sessionId, gamesCount: 2, paidAmount: 50, customer: { name: 'Kamran', phone: '0300 1112223' } }); club = r.club;
  assert.equal(r.status, 200);
  const books = send(club, 'GET', '/api/club/books').body as unknown as WebBooks;
  assert.equal(books.mode, 'local');
  assert.equal(books.clubName, 'Crystal Cue');
  const dues = duesList(books);
  assert.deepEqual(dues.people.map(p => [p.name, p.phone, p.due]), [['Kamran', '03001112223', 150]]);
  assert.equal(club.revision, 2, 'each change is one event');
});

test('collect, refund, discount and correct all work, as on a Free phone; the rules still refuse too much', () => {
  let club = seeded();
  const logId = club.state.logs[0].id;
  assert.equal(send(club, 'POST', '/api/club/finance', { logId, action: 'collect', amount: 5 }).status, 400, 'nothing is owed on a paid bill');
  let r = send(club, 'POST', '/api/club/finance', { logId, action: 'discount', amount: 50, reason: 'Regular customer' }); club = r.club;
  assert.equal(r.status, 200);
  r = send(club, 'POST', '/api/club/finance', { logId, action: 'refund', amount: 50, reason: 'Discount given back' }); club = r.club;
  assert.equal(r.status, 200);
  r = send(club, 'POST', '/api/club/finance', { logId, action: 'correct', gamesCount: 2, reason: 'Miscounted games' }); club = r.club;
  assert.equal(r.status, 200);
  const b = bill(club.state.logs[0], club.state.ledger);
  assert.deepEqual([b.games, b.sales, b.cash], [2, 150, 250]);
  assert.equal(send(club, 'POST', '/api/club/finance', { logId: 'missing', action: 'collect', amount: 1 }).status, 404);
});

test('naming a bill later, and tables, rates, order and timer lengths are saved in the browser', () => {
  let club = seeded();
  const logId = club.state.logs[0].id;
  let r = send(club, 'POST', '/api/club/customer', { logId, customer: { name: 'Usman' } }); club = r.club;
  assert.deepEqual(club.state.logs[0].customer, { name: 'Usman' });
  r = send(club, 'POST', '/api/club/customer', { logId, customer: null }); club = r.club;
  assert.equal(club.state.logs[0].customer, undefined);
  assert.equal(send(club, 'POST', '/api/club/customer', { logId: 'nope', customer: { name: 'Usman' } }).status, 404);
  // Settings need the running game stopped first, exactly as on the phone.
  assert.equal(send(club, 'POST', '/api/tables', { name: 'Table 3' }).status, 409);
  club = send(club, 'DELETE', '/api/sessions', { sessionId: club.state.sessions[0].id }).club;
  r = send(club, 'POST', '/api/tables', { name: 'Table 3', rates: { '6 Ball': 90 } }); club = r.club;
  const added = r.body as unknown as { id: string; rates: Record<string, number> };
  assert.equal(added.rates['6 Ball'], 90);
  club = send(club, 'PUT', '/api/tables', { id: T1, name: 'VIP' }).club;
  club = send(club, 'PATCH', '/api/tables', { order: [added.id, T1] }).club;
  assert.deepEqual(club.state.tables.map(t => t.name), ['Table 3', 'VIP', 'Table 2']);
  club = send(club, 'DELETE', '/api/tables', { id: T2 }).club;
  assert.deepEqual((send(club, 'GET', '/api/tables').body as unknown as { name: string }[]).map(t => t.name), ['Table 3', 'VIP']);
  club = send(club, 'PUT', '/api/club/durations', { durations: { '6 Ball': 540 } }).club;
  assert.equal(club.state.durations['6 Ball'], 540);
  assert.equal(send(club, 'PUT', '/api/club/durations', { durations: { '6 Ball': 5 } }).status, 400);
});

test('requests that are not about the club go to the server', () => {
  const club = seeded();
  for (const [method, path] of [['GET', '/api/me'], ['POST', '/api/owner/support'], ['GET', '/api/pro/plans'], ['DELETE', '/api/club/data']]) {
    assert.equal(answerLocally(club, { method, path }, context), null, `${method} ${path}`);
  }
});

test('a backup restores only into the same club, and a damaged file is refused', () => {
  const club = seeded();
  const text = JSON.stringify(makeBackup(club, 'Crystal Cue', context.now));
  const back = readBackup(text, 'club-1');
  assert.ok(!('problem' in back) && back.state.logs.length === 1);
  assert.match((readBackup(text, 'club-2') as { problem: string }).problem, /another club \(Crystal Cue\)/);
  assert.match((readBackup('not json', 'club-1') as { problem: string }).problem, /not a CueCloud backup/);
  const broken = JSON.parse(text); broken.state.logs = 'x';
  assert.match((readBackup(JSON.stringify(broken), 'club-1') as { problem: string }).problem, /damaged/);
});
