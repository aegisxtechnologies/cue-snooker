import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_PLANS, entitlementFor, type SubscriptionRecord } from '../src/core/entitlements';
import { totalsOf } from '../apps/mobile/src/pro/club-db';
import { addClub, currentClub, dbNameFor, editClub, ensureFirstClub, readClubs, RegistryError, setArchived, syncCurrent, visibleClubs } from '../apps/mobile/src/pro/club-registry';
import { ACTIVE_CLUB_KEY, activeDbName, DEFAULT_CLUB_DB, setActiveClub, writeProCache } from '../apps/mobile/src/pro-gate';

const DAY = 86_400_000, T0 = Date.parse('2026-12-14T10:00:00Z');
function memory() {
  const map = new Map<string, string>();
  return { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => { map.set(k, v); }, removeItem: (k: string) => { map.delete(k); }, map };
}
const profile = { name: 'Crystal Cue Club', city: 'Karachi', address: '' };
const refused = (fn: () => unknown, code: string) => assert.throws(fn, (e: unknown) => e instanceof RegistryError && e.code === code);

test('the first club is the original database, listed once, never moved', () => {
  const store = memory();
  const a = ensureFirstClub('o1', profile, T0, store), b = ensureFirstClub('o1', { ...profile, name: 'Ignored' }, T0 + 5, store);
  assert.equal(a.length, 1); assert.equal(a[0].dbName, DEFAULT_CLUB_DB); assert.deepEqual(a, b);
});

test('every added club gets its own database; none is the original', () => {
  const store = memory();
  ensureFirstClub('o1', profile, T0, store);
  const one = addClub('o1', { name: 'Royal Snooker Lounge', city: 'Rawalpindi', address: '' }, 3, T0, store);
  const two = addClub('o1', { name: 'Break Point Club', city: 'Lahore', address: '' }, 3, T0, store);
  const names = new Set([DEFAULT_CLUB_DB, one.dbName, two.dbName]);
  assert.equal(names.size, 3);
  assert.match(one.dbName, /^cue_club_[A-Za-z0-9_]+$/);
  assert.equal(dbNameFor('a-b-c'), 'cue_club_a_b_c');
});

test('the plan limit stops the next club on the phone too, and archived clubs do not use a slot', () => {
  const store = memory();
  ensureFirstClub('o1', profile, T0, store);
  addClub('o1', { name: 'Second Club', city: '', address: '' }, 2, T0, store);
  refused(() => addClub('o1', { name: 'Third Club', city: '', address: '' }, 2, T0, store), 'LIMIT_REACHED');
  const second = readClubs('o1', store)[1];
  setArchived('o1', second.id, true, { currentId: readClubs('o1', store)[0].id, limit: 2, now: T0 }, store);
  addClub('o1', { name: 'Third Club', city: '', address: '' }, 2, T0, store);
  assert.equal(readClubs('o1', store).length, 3, 'the archived club is still stored');
  refused(() => setArchived('o1', second.id, false, { currentId: null, limit: 2, now: T0 }, store), 'LIMIT_REACHED');
});

test('archiving never deletes; the club in use and the last visible club cannot be archived', () => {
  const store = memory();
  const [first] = ensureFirstClub('o1', profile, T0, store);
  refused(() => setArchived('o1', first.id, true, { currentId: null, limit: 3, now: T0 }, store), 'LAST_CLUB');
  const second = addClub('o1', { name: 'Second Club', city: '', address: '' }, 3, T0, store);
  refused(() => setArchived('o1', second.id, true, { currentId: second.id, limit: 3, now: T0 }, store), 'CURRENT_CLUB');
  setArchived('o1', second.id, true, { currentId: first.id, limit: 3, now: T0 }, store);
  assert.equal(visibleClubs(readClubs('o1', store)).length, 1); assert.equal(readClubs('o1', store).length, 2);
});

test('editing keeps the database; names are validated; the open club\'s own profile wins', () => {
  const store = memory();
  const [first] = ensureFirstClub('o1', profile, T0, store);
  const second = addClub('o1', { name: 'Second Club', city: '', address: '' }, 3, T0, store);
  refused(() => editClub('o1', second.id, { name: ' ', city: '', address: '' }, store), 'INVALID_NAME');
  const edited = editClub('o1', second.id, { name: 'Second Club Lahore', city: 'Lahore', address: 'Mall Road' }, store);
  assert.equal(edited.dbName, second.dbName); assert.equal(edited.address, 'Mall Road');
  const synced = syncCurrent('o1', readClubs('o1', store), first.dbName, { name: 'Crystal Cue Club DHA', city: 'Karachi', address: 'DHA' }, store);
  assert.equal(currentClub(synced, first.dbName)!.name, 'Crystal Cue Club DHA');
  assert.equal(readClubs('o1', store)[0].name, 'Crystal Cue Club DHA', 'saved, not only shown');
  assert.equal(readClubs('o1', store)[1].name, 'Second Club Lahore', 'other clubs untouched');
});

test('a Free phone always opens the original database', () => {
  assert.equal(activeDbName(T0, memory()), DEFAULT_CLUB_DB);
});

function proStore(opts: { ends?: number; kept?: string | null } = {}) {
  const store = memory();
  const sub: SubscriptionRecord = { ownerId: 'o1', planKey: 'pro_monthly', status: 'active', trialEndsAt: null, currentPeriodEnd: new Date(opts.ends ?? T0 + 10 * DAY).toISOString(), provider: 'stub', providerLabel: null, providerRef: null, priceSnapshotRs: 2500, discountCode: null, activeClubId: opts.kept ?? null, cancelledAt: null, trialUsed: true, createdAt: new Date(T0).toISOString() };
  writeProCache('o1', entitlementFor(sub, DEFAULT_PLANS, T0), store, T0);
  return store;
}

test('Pro opens the chosen club; once Pro lapses the phone opens the club the owner kept, else the first', () => {
  const store = proStore();
  const [first] = ensureFirstClub('o1', profile, T0, store);
  const second = addClub('o1', { name: 'Second Club', city: '', address: '' }, 3, T0, store);
  setActiveClub('o1', second.dbName, store);
  assert.equal(activeDbName(T0, store), second.dbName);
  // Pro ended long ago and the owner chose the second club to stay active.
  const kept = proStore({ ends: T0 - 30 * DAY, kept: second.id });
  for (const [k, v] of store.map) if (!k.startsWith('cue.pro.cache')) kept.setItem(k, v);
  assert.equal(activeDbName(T0, kept), second.dbName);
  // No choice recorded: the first club stays.
  const none = proStore({ ends: T0 - 30 * DAY, kept: null });
  for (const [k, v] of store.map) if (!k.startsWith('cue.pro.cache')) none.setItem(k, v);
  assert.equal(activeDbName(T0, none), DEFAULT_CLUB_DB);
  assert.ok(first);
});

test('a damaged or unsafe active-club record falls back to the original database', () => {
  for (const raw of ['not json', '{}', JSON.stringify({ ownerId: 'o1', dbName: '../../etc/passwd' }), JSON.stringify({ ownerId: 'o1', dbName: 'cue_club_v1; DROP' })]) {
    const store = proStore(); store.setItem(ACTIVE_CLUB_KEY, raw);
    assert.equal(activeDbName(T0, store), DEFAULT_CLUB_DB);
  }
  assert.throws(() => setActiveClub('o1', 'bad name', memory()));
});

const log = (id: string, at: string, cash: number, paid?: number) => ({ id, sessionId: 's' + id, tableId: 't1', tableName: 'Table 1', gameType: 'Full Frame', gamesCount: 1, cashAmount: cash, rate: cash, ...(paid === undefined ? {} : { initialPaid: paid }), timestamp: at });

test('overview totals count only the chosen period and report unpaid', () => {
  const today = new Date(T0).toISOString(), lastMonth = new Date(T0 - 40 * DAY).toISOString();
  const state = { tables: [{ id: 't1', name: 'Table 1', rates: {} }, { id: 't2', name: 'Table 2', rates: {} }], sessions: [{ id: 'x' }], ledger: [], logs: [log('a', today, 250), log('b', today, 150, 0), log('c', lastMonth, 900)] };
  const day = totalsOf(state as never, 'today', T0 + 1000);
  assert.equal(day.sales, 400); assert.equal(day.games, 2); assert.equal(day.unpaid, 150); assert.equal(day.running, 1); assert.equal(day.tables, 2);
  const month = totalsOf(state as never, 'month', T0 + 1000);
  assert.equal(month.sales, 400, 'last month is outside this month');
});
