import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DurableClubRepository } from '../apps/mobile/src/durable-club';
import { applyEvent, emptyState, type Event, type State } from '../src/core/club-sync';
import type { StaffGrant } from '../src/core/staff-access';

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as { DatabaseSync: new (path: string) => { exec(s: string): void; prepare(s: string): { run(...v: unknown[]): unknown; all(...v: unknown[]): Record<string, unknown>[] }; close(): void } };
function fixture() {
  const dir = mkdtempSync(join(tmpdir(), 'cue-upgrade-'));
  const raw = new DatabaseSync(join(dir, 'club.sqlite'));
  const driver = { execute: async (s: string) => raw.exec(s), run: async (s: string, v: unknown[] = []) => raw.prepare(s).run(...v), query: async (s: string, v: unknown[] = []) => ({ values: raw.prepare(s).all(...v) }) };
  return { driver, close: () => { raw.close(); rmSync(dir, { recursive: true, force: true }); } };
}
const rates = { '6 Ball': 120, '10 Ball': 160, 'Full Frame': 300, Century: 500 };
const tables = (device: string) => [{ id: 'table-1', name: 'Table 1', ownerDeviceId: device, rates }, { id: 'table-2', name: 'Table 2', ownerDeviceId: device, rates }];

/**
 * A stand-in for the two routes this flow calls, with the same rules as the real ones: owner sign-in registers the device
 * (device limit, labels), and /api/device-sync takes one event at a time, wants consecutive baseRevision, and refuses an
 * event with no staff attribution unless an owner approved it. It applies events with the real reducer.
 */
function server(opts: { revision?: number; state?: State; deviceLimit?: number; existed?: boolean } = {}) {
  const s = { paused: false, retained: true, state: opts.state ?? emptyState(), revision: opts.revision ?? 0, devices: new Map<string, { name: string; model: string; appVersion: string }>(), failAfter: Infinity, sent: 0, offline: false, ownerCalls: 0, approvedCalls: 0 };
  const ownerToken = 'owner-session-token', deviceToken = 'device-token';
  const grant: StaffGrant = { id: 'session-1', user: { id: 'owner-1', username: 'owner', name: 'Owner', role: 'owner' }, expiresAt: new Date(Date.now() + 12 * 3600 * 1000).toISOString() };
  const transport: typeof fetch = async (input, init) => {
    if (s.offline) throw new Error('Offline');
    const url = new URL(String(input));
    const body = JSON.parse(String(init?.body ?? '{}'));
    const headers = new Headers(init?.headers);
    if (url.pathname === '/api/device-sync/owner') {
      s.ownerCalls++;
      if (headers.get('authorization') !== 'Bearer supabase-access-token') return Response.json({ error: 'Your sign-in expired. Sign in again.', code: 'AUTH_REJECTED' }, { status: 401 });
      const limit = opts.deviceLimit ?? 5;
      if (!s.devices.has(body.deviceId) && s.devices.size >= limit) return Response.json({ error: `Your plan allows ${limit} devices.`, code: 'LIMIT_REACHED' }, { status: 402 });
      // Like the real route: the first phone to join takes over the tables the website was holding.
      s.state = { ...s.state, tables: s.state.tables.map(t => t.ownerDeviceId.startsWith('web-') ? { ...t, ownerDeviceId: body.deviceId } : t) };
      s.devices.set(body.deviceId, { name: body.deviceName ?? '', model: body.model ?? '', appVersion: body.appVersion ?? '' });
      return Response.json({ clubId: 'club-pro', proClubId: body.proClubId, clubName: 'Crystal Cue Club', revision: s.revision, state: s.state, staffRequired: true, ...(opts.existed === undefined ? {} : { clubExisted: opts.existed }), session: grant, deviceToken, staffToken: ownerToken });
    }
    assert.equal(url.pathname, '/api/device-sync');
    assert.equal(headers.get('authorization'), 'Bearer ' + deviceToken);
    if (s.paused) return Response.json({ code: 'PRO_REQUIRED', plan: { ownerId: 'test-account' }, retainedDevice: s.retained }, { status: 402 });
    const acknowledged: string[] = [];
    for (const event of body.events as Event[]) {
      if (headers.get('x-cue-staff-token') !== ownerToken) return Response.json({ error: 'Sign in', code: 'STAFF_REQUIRED' }, { status: 401 });
      if (!event.actor && body.approveLegacy !== true) return Response.json({ error: 'An owner must review changes queued before staff sign-in.', code: 'LEGACY_REVIEW' }, { status: 403 });
      if (!event.actor) s.approvedCalls++;
      if (s.sent >= s.failAfter) throw new Error('Connection lost');
      if (event.baseRevision !== s.revision) return Response.json({ conflict: true }, { status: 409 });
      s.state = applyEvent(s.state, { ...event, actor: { id: grant.user.id, name: grant.user.name, sessionId: grant.id } }, body.deviceId);
      s.revision++; s.sent++; acknowledged.push(event.id);
    }
    return Response.json({ clubId: 'club-pro', state: s.state, revision: s.revision, acknowledged, staffRequired: true, staffSession: grant });
  };
  return { s, transport };
}

/** A Free club with some real history, built the way a Free phone builds it: offline, event by event. */
async function freeClub(repo: DurableClubRepository) {
  const device = repo.status().deviceId;
  await repo.saveSettings(tables(device), repo.read().durations);
  for (let i = 0; i < 4; i++) {
    const session = await repo.start('table-1', '6 Ball');
    await repo.log(session.id, 2, i % 2 ? 0 : undefined);
  }
  const unpaid = repo.read().logs.find(l => l.cashAmount === 240 && repo.read().ledger?.length === undefined)!;
  void unpaid;
  const open = await repo.start('table-2', '10 Ball');
  await repo.stop(open.id);
}

test('a Free club moves to the cloud with every saved change kept and uploaded once', async () => {
  const f = fixture();
  try {
    const { s, transport } = server();
    const repo = await new DurableClubRepository(f.driver, transport).open();
    await freeClub(repo);
    const total = repo.status().pending, before = repo.read();
    assert.ok(total >= 11);
    assert.equal(repo.status().paired, false);

    await repo.upgradeToCloud('https://dev.example', 'supabase-access-token', { deviceName: 'Counter phone', model: 'Redmi Note 12', appVersion: '1.4.0' });

    const status = repo.status();
    assert.equal(status.paired, true);
    assert.equal(status.pending, 0, 'everything uploaded');
    assert.equal(status.uploadTotal, 0, 'the upload marker is cleared when done');
    assert.equal(s.revision, total);
    assert.equal(s.approvedCalls, total, 'each unsigned change was approved by the owner session, none skipped');
    assert.equal(s.state.logs.length, before.logs.length);
    assert.equal(s.state.tables.length, 2);
    assert.equal(repo.read().logs.length, before.logs.length, 'the phone still has all its bills');
    assert.equal(repo.status().conflicts, 0, 'nothing was archived');
    assert.deepEqual(s.devices.get(status.deviceId), { name: 'Counter phone', model: 'Redmi Note 12', appVersion: '1.4.0' });
    assert.equal(status.deviceName, 'Counter phone');
    assert.deepEqual(repo.settingsBase()?.tables.map(t => t.id), ['table-1', 'table-2']);
  } finally { f.close(); }
});

test('an upload cut off half way keeps the rest waiting and carries on by itself', async () => {
  const f = fixture();
  try {
    const { s, transport } = server();
    const repo = await new DurableClubRepository(f.driver, transport).open();
    await freeClub(repo);
    const total = repo.status().pending;
    s.failAfter = 5;
    await repo.upgradeToCloud('https://dev.example', 'supabase-access-token');
    assert.equal(repo.status().pending, total - 5);
    assert.equal(repo.status().uploadTotal, total, 'the total is remembered so progress can be shown');
    assert.equal(repo.status().connected, false);
    assert.ok(repo.status().offlineSince, 'offline time is recorded');
    s.failAfter = Infinity;
    await repo.sync();
    assert.equal(repo.status().pending, 0);
    assert.equal(repo.status().uploadTotal, 0);
    assert.equal(repo.status().offlineSince, null);
    assert.equal(s.revision, total);
  } finally { f.close(); }
});

test('a cloud club that already has history is never merged with this phone: the phone keeps an archive and adopts the server', async () => {
  const f = fixture();
  try {
    const existing = applyEvent(emptyState(), { id: 'seed-1', deviceId: 'tablet', baseRevision: 0, occurredAt: new Date().toISOString(), offline: false, operation: { kind: 'settings', tables: tables('tablet'), durations: emptyState().durations } }, 'tablet');
    const { s, transport } = server({ revision: 7, state: existing });
    const repo = await new DurableClubRepository(f.driver, transport).open();
    await freeClub(repo);
    const savedLogs = repo.read().logs.length;
    await repo.upgradeToCloud('https://dev.example', 'supabase-access-token');
    assert.equal(s.sent, 0, 'nothing from this phone was uploaded');
    assert.equal(repo.status().pending, 0);
    assert.equal(repo.read().logs.length, 0, 'the screen shows the cloud club');
    assert.equal(repo.status().conflicts, 1, 'the Free club is kept in the phone archive');
    assert.ok(savedLogs > 0);
  } finally { f.close(); }
});

/** What a brand-new Free owner's phone has: two named tables, every price 0, nothing played. */
async function starterOnly(repo: DurableClubRepository) {
  const zero = { '6 Ball': 0, '10 Ball': 0, 'Full Frame': 0, Century: 0 };
  await repo.saveSettings([1, 2].map(n => ({ id: 'starter-' + n, name: 'Table ' + n, rates: { ...zero } })), repo.read().durations);
}
const websiteClub = () => applyEvent(emptyState(), { id: 'seed-web', deviceId: 'web-owner', baseRevision: 0, occurredAt: new Date().toISOString(), offline: false, operation: { kind: 'settings', tables: tables('web-owner').map(t => ({ ...t, rates: { '6 Ball': 100, '10 Ball': 140, 'Full Frame': 250, Century: 450 } })), durations: emptyState().durations } }, 'web-owner');

test('an owner who set the club up on the website keeps those tables and prices when a phone with only empty starter tables connects', async () => {
  const f = fixture();
  try {
    const { s, transport } = server({ state: websiteClub(), existed: true });
    const repo = await new DurableClubRepository(f.driver, transport).open();
    await starterOnly(repo);
    await repo.upgradeToCloud('https://dev.example', 'supabase-access-token');
    assert.equal(s.sent, 0, 'the empty starter tables were not uploaded over the website\'s');
    assert.equal(repo.status().pending, 0);
    assert.deepEqual(repo.read().tables.map(t => [t.id, t.rates['10 Ball']]), [['table-1', 140], ['table-2', 140]]);
    assert.equal(repo.status().conflicts, 0, 'nothing worth keeping, so nothing is archived');
    assert.equal(repo.status().paired, true);
  } finally { f.close(); }
});

test('a phone with its own prices or bills still moves its club up, even when the website already set the club up', async () => {
  const f = fixture();
  try {
    const { s, transport } = server({ state: websiteClub(), existed: true });
    const repo = await new DurableClubRepository(f.driver, transport).open();
    await freeClub(repo);
    const total = repo.status().pending;
    await repo.upgradeToCloud('https://dev.example', 'supabase-access-token');
    assert.equal(s.sent, total, 'every saved change was uploaded');
    assert.equal(repo.status().conflicts, 0);
    assert.equal(repo.read().logs.length > 0, true, 'the phone keeps its bills');
  } finally { f.close(); }
});

test('a club the phone itself just created keeps the phone\'s empty starter tables as before', async () => {
  const f = fixture();
  try {
    const { s, transport } = server({ existed: false });
    const repo = await new DurableClubRepository(f.driver, transport).open();
    await starterOnly(repo);
    const total = repo.status().pending;
    await repo.upgradeToCloud('https://dev.example', 'supabase-access-token');
    assert.equal(s.sent, total);
    assert.deepEqual(repo.read().tables.map(t => t.id), ['starter-1', 'starter-2']);
  } finally { f.close(); }
});

test('a refused sign-in (device limit) changes nothing on the phone', async () => {
  const f = fixture();
  try {
    const { transport } = server({ deviceLimit: 0 });
    const repo = await new DurableClubRepository(f.driver, transport).open();
    await freeClub(repo);
    const pending = repo.status().pending, logs = repo.read().logs.length;
    await assert.rejects(repo.upgradeToCloud('https://dev.example', 'supabase-access-token'), /allows 0 devices/);
    assert.equal(repo.status().paired, false);
    assert.equal(repo.status().pending, pending);
    assert.equal(repo.read().logs.length, logs);
    assert.equal(repo.status().uploadTotal, 0);
  } finally { f.close(); }
});

test('a wrong or expired sign-in token is refused and nothing is uploaded', async () => {
  const f = fixture();
  try {
    const { s, transport } = server();
    const repo = await new DurableClubRepository(f.driver, transport).open();
    await freeClub(repo);
    await assert.rejects(repo.upgradeToCloud('https://dev.example', 'stale-token'), /expired/);
    assert.equal(s.revision, 0);
    assert.equal(repo.status().paired, false);
  } finally { f.close(); }
});

test('unlinking keeps the club and its saved changes on the phone and returns it to local-only', async () => {
  const f = fixture();
  try {
    const { s, transport } = server();
    const repo = await new DurableClubRepository(f.driver, transport).open();
    await freeClub(repo);
    await repo.upgradeToCloud('https://dev.example', 'supabase-access-token');
    const logs = repo.read().logs.length;
    s.offline = true; await repo.start('table-1', '6 Ball');
    await repo.unlink();
    const status = repo.status();
    assert.equal(status.paired, false);
    assert.equal(status.currentStaff, null);
    assert.equal(repo.read().logs.length, logs);
    assert.equal(repo.read().sessions.length, 1, 'work done offline is still there');
    assert.equal(status.pending, 1);
    await repo.nameThisDevice('  Front phone  ');
    assert.equal(repo.status().deviceName, 'Front phone');
  } finally { f.close(); }
});

test('a table can start while the first cloud upload is still draining', async () => {
  const f = fixture();
  try {
    const { s, transport } = server();
    const firstEvent = Promise.withResolvers<void>();
    const releaseFirst = Promise.withResolvers<void>();
    let paused = false;
    const delayed: typeof fetch = async (input, init) => {
      const body = JSON.parse(String(init?.body ?? '{}'));
      if (!paused && body.events?.length) {
        paused = true;
        firstEvent.resolve();
        await releaseFirst.promise;
      }
      return transport(input, init);
    };
    const repo = await new DurableClubRepository(f.driver, delayed).open();
    await freeClub(repo);
    const total = repo.status().pending;
    const uploading = repo.upgradeToCloud('https://dev.example', 'supabase-access-token');
    await firstEvent.promise;
    const started = repo.start('table-1', '6 Ball').then(session => ({ session, uploaded: s.sent }));
    releaseFirst.resolve();
    const result = await started;
    assert.ok(result.uploaded < total, 'the local operation finishes before the original upload');
    await uploading;
    assert.equal(repo.status().pending, 0);
    assert.equal(s.state.sessions[0].id, result.session.id);
  } finally { f.close(); }
});

test('the retained owner keeps local access after the cloud session expires', async t => {
  t.mock.timers.enable({ apis: ['Date'] });
  const f = fixture();
  try {
    const { s, transport } = server();
    const repo = await new DurableClubRepository(f.driver, transport).open();
    await repo.setAccount({ userId: 'test-account', email: 'owner@example.test', clubName: 'Test club', city: '', signedInAt: new Date().toISOString() });
    await freeClub(repo);
    await repo.upgradeToCloud('https://dev.example', 'supabase-access-token', { proClubId: 'extra-club' });
    assert.equal(repo.status().proClubId, 'extra-club');

    t.mock.timers.tick(13 * 3600 * 1000);
    s.paused = true;
    await repo.sync();
    assert.equal(repo.status().currentStaff, null);
    assert.equal(repo.status().localOnly, true);
    const session = await repo.start('table-1', '6 Ball');
    assert.equal(repo.pendingEvents()[0].actor?.id, 'owner-1');
    assert.equal(s.state.sessions.length, 0);

    const reopened = await new DurableClubRepository(f.driver, transport).open();
    assert.equal(reopened.status().localOnly, true);
    assert.equal(reopened.status().proClubId, 'extra-club');
    await reopened.log(session.id, 1);
    assert.equal(reopened.status().pending, 2);
    s.retained = false;
    await reopened.sync();
    assert.equal(reopened.status().localOnly, false);
    await assert.rejects(reopened.start('table-2', '6 Ball'), /paused on this phone/);
    assert.equal(reopened.status().pending, 2);
  } finally { f.close(); }
});

test('cloud restore archives older local records before it adopts the restored revision', async () => {
  const f = fixture();
  try {
    const { s, transport } = server();
    let fail = true;
    const adapter: typeof fetch = async (input, init) => {
      if (new URL(String(input)).pathname !== '/api/pro/backups/backup-fixture/restore') return transport(input, init);
      const { expectedRevision } = JSON.parse(String(init?.body));
      assert.equal(expectedRevision, s.revision);
      assert.equal(new Headers(init?.headers).get('Authorization'), 'Bearer device-token');
      if (fail) return Response.json({ error: 'Try again' }, { status: 409 });
      return Response.json({ clubId: 'club-pro', revision: expectedRevision + 1, state: emptyState() });
    };
    const repository = await new DurableClubRepository(f.driver, adapter).open();
    await freeClub(repository);
    await repository.upgradeToCloud('https://dev.example', 'supabase-access-token');
    const revision = repository.status().revision;
    const bills = repository.read().logs.length;
    await assert.rejects(repository.restoreCloudBackup('backup-fixture', revision), /Try again/);
    assert.equal(repository.archives()[0].state.logs.length, bills);
    assert.equal(repository.read().logs.length, bills);
    fail = false;
    await repository.restoreCloudBackup('backup-fixture', revision);
    const reopened = await new DurableClubRepository(f.driver, adapter).open();
    assert.equal(reopened.status().revision, revision + 1);
    assert.equal(reopened.read().logs.length, 0);
    assert.ok(reopened.archives().some(archive => archive.state.logs.length === bills));
  } finally { f.close(); }
});

test('a lost connection is remembered as offline-since and cleared by the next good sync', async () => {
  const f = fixture();
  try {
    const { s, transport } = server();
    const repo = await new DurableClubRepository(f.driver, transport).open();
    await freeClub(repo);
    await repo.upgradeToCloud('https://dev.example', 'supabase-access-token');
    assert.equal(repo.status().offlineSince, null);
    s.offline = true;
    await repo.start('table-1', '6 Ball');
    await repo.sync();
    const first = repo.status().offlineSince;
    assert.ok(first);
    await repo.sync();
    assert.equal(repo.status().offlineSince, first, 'it keeps the time the connection was first lost');
    assert.equal(repo.pendingEvents().length, 1);
    s.offline = false;
    await repo.sync();
    assert.equal(repo.status().offlineSince, null);
    assert.equal(repo.pendingEvents().length, 0);
  } finally { f.close(); }
});
