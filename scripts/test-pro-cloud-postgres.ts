import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { POST as signIn } from '../src/app/api/device-sync/owner/route';
import { POST as staffAction } from '../src/app/api/device-sync/staff/route';
import { GET as listBackups, POST as createBackup } from '../src/app/api/pro/backups/route';
import { POST as restoreBackup } from '../src/app/api/pro/backups/[id]/restore/route';
import { GET as getSummary, PUT as saveSummary } from '../src/app/api/pro/summary/route';
import { GET as previewSummary } from '../src/app/api/pro/summary/preview/route';
import { POST as testSummary } from '../src/app/api/pro/summary/test/route';
import { POST as cronBackup } from '../src/app/api/cron/backup/route';
import { POST as cronSummary } from '../src/app/api/cron/summary/route';
import { lockCloudClub } from '../src/lib/pro-cloud-access';
import { runClubSummary } from '../src/lib/pro-summary';
import { storeBackup } from '../src/lib/pro-backups';
import { gunzipSync } from 'node:zlib';
import { POST as sync } from '../src/app/api/device-sync/route';
import { GET as listDevices } from '../src/app/api/pro/devices/route';
import { PATCH as renameDevice, DELETE as revokeDevice } from '../src/app/api/pro/devices/[id]/route';
import { emptyState, type Event } from '../src/core/club-sync';
import { prisma } from '../src/lib/prisma';

async function main() {
  const db = new URL(process.env.DATABASE_URL ?? '');
  assert.ok(['localhost', '127.0.0.1'].includes(db.hostname) && ['35439', '55439'].includes(db.port) && db.pathname === '/cue_sync_dev',
    'Use the isolated localhost development database');
  const ownerId = randomUUID();
  const otherOwnerId = randomUUID();
  const extraId = randomUUID();
  const otherClubId = randomUUID();
  const authOrigin = 'https://cue-auth-test.invalid';
  process.env.PIN_PEPPER = randomBytes(32).toString('hex');
  process.env.CRON_SECRET = randomBytes(32).toString('hex');
  process.env.NEXT_PUBLIC_SUPABASE_URL = authOrigin;
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'local-integration-test';
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    assert.equal(url.origin, authOrigin, 'Only the local Supabase verification stub is expected');
    assert.equal(url.pathname, '/auth/v1/user');
    const token = new Headers(init?.headers).get('Authorization');
    const id = token === 'Bearer local-owner' ? ownerId : token === 'Bearer local-other' ? otherOwnerId : null;
    return id ? Response.json({ id, email_confirmed_at: new Date().toISOString(), user_metadata: {} }) : Response.json({}, { status: 401 });
  };

  const request = (path: string, token: string, method = 'POST', body?: object, staffToken?: string) => new Request('https://cue-api-test.invalid' + path, {
    method, headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', ...(staffToken ? { 'X-Cue-Staff-Token': staffToken } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  let websiteId = '';
  try {
    const website = await prisma.club.create({ data: { name: 'Test primary', city: '', waNumber: '' } });
    websiteId = website.id;
    await prisma.user.create({ data: { supabaseId: ownerId, clubId: website.id, name: 'Test owner', phone: '+12025550123', role: 'owner' } });
    await prisma.proSubscription.create({ data: { ownerSupabaseId: ownerId, planKey: 'pro_monthly', status: 'active', provider: 'stub', priceSnapshotRs: 2500, currentPeriodEnd: new Date(Date.now() + 86400000) } });
    await prisma.proClub.createMany({ data: [{ id: extraId, ownerSupabaseId: ownerId, name: 'Test second club' }, { id: otherClubId, ownerSupabaseId: otherOwnerId, name: 'Another owner club' }] });

    const enroll = (deviceId: string, proClubId?: string) => signIn(request('/api/device-sync/owner', 'local-owner', 'POST', { deviceId, proClubId }));
    const primaryDevice = randomUUID(), firstDevice = randomUUID(), secondDevice = randomUUID();
    const primary = await enroll(primaryDevice);
    assert.equal(primary.status, 200);
    const primaryLink = await primary.json();
    assert.equal((await enroll(randomUUID(), otherClubId)).status, 404);
    const first = await enroll(firstDevice, extraId);
    const second = await enroll(secondDevice, extraId);
    assert.equal(first.status, 200);
    assert.equal(second.status, 200);
    const a = await first.json(), b = await second.json();
    assert.notEqual(a.clubId, primaryLink.clubId);
    assert.equal(a.clubId, b.clubId);
    assert.equal(a.proClubId, extraId);
    assert.equal((await enroll(firstDevice)).status, 409);

    type Link = { deviceToken: string; staffToken: string };
    const send = (id: string, link: Link, events: Event[] = [], inspectEvents?: Event[]) => sync(request('/api/device-sync', link.deviceToken, 'POST',
      { deviceId: id, protocol: 3, events, inspectEvents, approveLegacy: !!events.length }, link.staffToken));
    const tableId = randomUUID();
    const settings: Event = {
      id: randomUUID(), deviceId: firstDevice, baseRevision: 0, offline: false, occurredAt: new Date().toISOString(),
      operation: { kind: 'settings', tables: [{ id: tableId, name: 'Extra table', ownerDeviceId: firstDevice, rates: { '6 Ball': 100, '10 Ball': 140, 'Full Frame': 250, Century: 450 } }], durations: emptyState().durations },
    };
    assert.equal((await send(firstDevice, a, [settings])).status, 200);
    assert.equal((await (await send(secondDevice, b)).json()).state.tables[0].id, tableId);
    assert.equal((await (await send(primaryDevice, primaryLink)).json()).state.tables.length, 0);
    const conflicting = structuredClone({ ...settings, id: randomUUID(), deviceId: secondDevice });
    if (conflicting.operation.kind !== 'settings') throw new Error('Expected a settings event');
    conflicting.operation.tables[0].rates['6 Ball'] = 125;
    assert.equal((await send(secondDevice, b, [conflicting])).status, 409);
    const inspection = await send(secondDevice, b, [], [conflicting]);
    assert.equal(inspection.status, 200);
    const beforeReview = await inspection.json();
    assert.equal(beforeReview.state.tables[0].rates['6 Ball'], 100);
    const review = request('/api/device-sync', b.deviceToken, 'POST', {
      deviceId: secondDevice, protocol: 3, events: [conflicting], approveLegacy: true, reviewRevision: beforeReview.revision,
    }, b.staffToken);
    review.headers.set('X-Cue-Review-Token', b.staffToken);
    assert.equal((await sync(review)).status, 200);
    assert.equal((await (await send(firstDevice, a)).json()).state.tables[0].rates['6 Ball'], 125);

    const staff = (deviceId: string, link: Link, fields: object, staffToken: string | null = link.staffToken) =>
      staffAction(request('/api/device-sync/staff', link.deviceToken, 'POST', { deviceId, ...fields }, staffToken ?? undefined));
    const pin = '2974';
    const created = await staff(firstDevice, a, { action: 'team-create', name: 'Shift test staff', username: 'shift-test', role: 'staff', pin, clubIds: [primaryLink.clubId] });
    assert.equal(created.status, 201);
    const person = (await created.json()).staff;
    assert.equal(person.clubs.length, 2);
    assert.ok(!('pinHash' in person) && !('pin' in person));
    const firstDirectory = await staff(firstDevice, a, { action: 'pin-directory' }, null);
    assert.deepEqual((await firstDirectory.json()).staff.map((row: {id: string}) => row.id), [person.id]);
    const primaryDirectory = await staff(primaryDevice, primaryLink, { action: 'pin-directory' }, null);
    assert.notEqual((await primaryDirectory.json()).staff[0].id, person.id);
    for (let i = 0; i < 5; i++) {
      assert.equal((await staff(firstDevice, a, { action: 'pin-login', staffId: person.id, pin: '0000' }, null)).status, 401);
    }
    assert.equal((await staff(secondDevice, b, { action: 'pin-login', staffId: person.id, pin }, null)).status, 429);
    await prisma.deviceSyncStaff.update({ where: { id: person.id }, data: { pinLockedUntil: new Date(0) } });
    for (let i = 0; i < 8; i++) {
      assert.equal((await staff(secondDevice, b, { action: 'pin-login', staffId: 'missing-staff', pin: '0000' }, null)).status, 401);
    }
    assert.equal((await staff(secondDevice, b, { action: 'pin-login', staffId: person.id, pin }, null)).status, 429);
    const signedIn = await staff(firstDevice, a, { action: 'pin-login', staffId: person.id, pin }, null);
    assert.equal(signedIn.status, 200);
    const clerk = await signedIn.json();
    assert.equal((await staff(firstDevice, a, { action: 'team-list' }, clerk.token)).status, 403);
    const clerkLink = { deviceToken: a.deviceToken, staffToken: clerk.token };
    const ownerBackup = await createBackup(request('/api/pro/backups', a.deviceToken, 'POST', undefined, a.staffToken));
    assert.equal(ownerBackup.status, 201);
    const cleanBackup = (await ownerBackup.json()).backup;
    assert.equal((await listBackups(request('/api/pro/backups', a.deviceToken, 'GET', undefined, clerk.token))).status, 403);
    assert.equal((await previewSummary(request('/api/pro/summary/preview', a.deviceToken, 'GET', undefined, clerk.token))).status, 403);
    const rawBackup = await prisma.proCloudBackup.findUniqueOrThrow({ where: { id: cleanBackup.id } });
    const content = JSON.parse(gunzipSync(rawBackup.payload).toString());
    assert.equal(content.staff.length, 2);
    assert.ok(content.staff.every((row: object) => !('passwordHash' in row) && !('pinHash' in row)));
    const clerkActor = { id: clerk.session.user.id, sessionId: clerk.session.id, name: clerk.session.user.name };
    const started: Event = { id: randomUUID(), baseRevision: beforeReview.revision + 1, occurredAt: new Date().toISOString(),
      actor: clerkActor, deviceId: firstDevice, offline: false, operation: { kind: 'start', tableId, sessionId: randomUUID(), gameType: '6 Ball' } };
    assert.equal((await send(firstDevice, clerkLink, [started])).status, 200);
    if (started.operation.kind !== 'start') throw new Error('Expected a table start');
    const logged: Event = { ...started, id: randomUUID(), baseRevision: started.baseRevision + 1, occurredAt: new Date().toISOString(),
      operation: { kind: 'log', sessionId: started.operation.sessionId, logId: randomUUID(), gamesCount: 2, paidAmount: 200 } };
    assert.equal((await send(firstDevice, clerkLink, [logged])).status, 200);
    const { shifts } = await (await staff(firstDevice, a, { action: 'shift-list' }, clerk.token)).json();
    assert.equal(shifts[0].totals.sales, 250);
    assert.equal(shifts[0].totals.cash, 200);
    assert.equal(shifts[0].totals.due, 50);
    assert.equal((await staff(firstDevice, a, { action: 'shift-close', shiftId: clerk.shift.id, cashHandedOver: 200 }, clerk.token)).status, 200);
    assert.equal((await staff(firstDevice, a, { action: 'team-update', staffId: person.id, pin: '4731' })).status, 200);
    assert.equal((await staff(firstDevice, a, { action: 'shift-list' }, clerk.token)).status, 401);
    assert.equal((await staff(firstDevice, a, { action: 'team-remove', staffId: person.id })).status, 200);
    assert.equal((await staff(firstDevice, a, { action: 'pin-login', staffId: person.id, pin: '4731' }, null)).status, 401);
    assert.equal((await (await send(firstDevice, a)).json()).state.logs[0].loggedBy.name, 'Shift test staff');

    const savedSummary = await (await getSummary(request('/api/pro/summary', a.deviceToken, 'GET', undefined, a.staffToken))).json();
    const summary = { ...savedSummary.settings, enabled: true, sendAt: '00:00', shifts: true, recipients: [
      { id: randomUUID(), name: 'Test recipient', phone: '+12025550123', consent: true },
      { id: randomUUID(), name: 'Awaiting consent', phone: '+12025550124', consent: false },
    ] };
    const update = () => saveSummary(request('/api/pro/summary', a.deviceToken, 'PUT', summary, a.staffToken));
    assert.equal((await update()).status, 200);
    assert.equal((await update()).status, 409);
    const preview = await (await previewSummary(request('/api/pro/summary/preview', a.deviceToken, 'GET', undefined, a.staffToken))).json();
    assert.match(preview.text, /Sales: PKR 250/);
    assert.match(preview.text, /Shift test staff: PKR 200/);
    const test = await testSummary(request('/api/pro/summary/test', a.deviceToken, 'POST', { to: '+12025550125' }, a.staffToken));
    assert.equal((await test.json()).status, 'dev-not-sent');
    const runSummary = () => prisma.$transaction(async tx => runClubSummary(tx, await lockCloudClub(tx, a.clubId), Date.now()));
    assert.deepEqual((await Promise.all([runSummary(), runSummary()])).sort(), [0, 1]);
    const deliveries = await prisma.proSummaryDelivery.findMany({ where: { clubId: a.clubId } });
    assert.equal(deliveries.length, 2);
    assert.ok(deliveries.every(row => row.status === 'dev-not-sent'));
    assert.ok(deliveries.some(row => row.recipientKey === 'owner-test'));
    assert.ok(deliveries.some(row => /^[a-f0-9]{64}$/.test(row.recipientKey)));
    assert.equal((await cronBackup(request('/api/cron/backup', 'incorrect'))).status, 401);
    assert.equal((await cronSummary(request('/api/cron/summary', 'incorrect'))).status, 401);

    for (let day = 1; day <= 8; day++) {
      await prisma.$transaction(async tx => storeBackup(tx, await lockCloudClub(tx, a.clubId), 'auto', '2026-11-0' + day));
    }
    assert.equal(await prisma.proCloudBackup.count({ where: { clubId: a.clubId, kind: 'auto' } }), 7);
    const read = await (await listBackups(request('/api/pro/backups', a.deviceToken, 'GET', undefined, a.staffToken))).json();
    const restoreAt = (revision: number, link = a) => restoreBackup(
      request('/api/pro/backups/' + cleanBackup.id + '/restore', link.deviceToken, 'POST', { expectedRevision: revision }, link.staffToken),
      { params: Promise.resolve({ id: cleanBackup.id }) },
    );
    assert.equal((await restoreAt(0, primaryLink)).status, 404);
    assert.equal((await restoreAt(read.revision - 1)).status, 409);
    await prisma.proCloudBackup.update({ where: { id: cleanBackup.id }, data: { checksum: 'invalid' } });
    assert.equal((await restoreAt(read.revision)).status, 422);
    await prisma.proCloudBackup.update({ where: { id: cleanBackup.id }, data: { checksum: rawBackup.checksum } });
    const restore = await restoreAt(read.revision);
    assert.equal(restore.status, 200);
    const restored = await restore.json();
    assert.equal(restored.revision, read.revision + 1);
    assert.equal(restored.state.logs.length, 0);
    const preserved = await prisma.proCloudBackup.findFirstOrThrow({ where: { clubId: a.clubId, kind: 'pre_restore' } });
    assert.equal(JSON.parse(gunzipSync(preserved.payload).toString()).state.logs.length, 1);
    assert.equal((await restoreAt(read.revision)).status, 409);
    assert.equal((await (await send(secondDevice, b)).json()).state.logs.length, 0);

    const context = { params: Promise.resolve({ id: secondDevice }) };
    assert.equal((await renameDevice(request('/api/pro/devices/' + secondDevice, 'local-owner', 'PATCH', { name: 'Counter tablet' }), context)).status, 200);
    const devices = await (await listDevices(request('/api/pro/devices', 'local-owner', 'GET'))).json();
    assert.equal(devices.devices.find((d: { id: string }) => d.id === secondDevice).name, 'Counter tablet');

    await prisma.proSubscription.update({ where: { ownerSupabaseId: ownerId }, data: { status: 'paused', activeClubId: extraId } });
    const retained = await send(firstDevice, a);
    assert.equal(retained.status, 402);
    assert.equal((await listBackups(request('/api/pro/backups', a.deviceToken, 'GET', undefined, a.staffToken))).status, 402);
    assert.equal((await staff(firstDevice, a, { action: 'pin-directory' }, null)).status, 402);
    assert.equal((await staff(firstDevice, a, { action: 'login', username: 'shift-test', password: 'fixture-only-value' }, null)).status, 402);
    assert.equal((await retained.json()).retainedDevice, true);
    assert.equal((await (await send(secondDevice, b)).json()).retainedDevice, false);
    assert.equal((await (await send(primaryDevice, primaryLink)).json()).retainedDevice, false);
    await prisma.proSubscription.update({ where: { ownerSupabaseId: ownerId }, data: { status: 'active' } });
    assert.equal((await revokeDevice(request('/api/pro/devices/' + secondDevice, 'local-owner', 'DELETE'), context)).status, 200);
    assert.equal((await send(secondDevice, b)).status, 401);
    assert.equal((await send(firstDevice, a)).status, 200);
    console.log('Pro cloud PostgreSQL checks passed: isolated clubs, two devices, conflicts, retention, cross-club staff, PIN lockout, shift cash, session revocation, backup retention, restore, summary consent and duplicate prevention.');
  } finally {
    globalThis.fetch = originalFetch;
    const links = await prisma.deviceSyncClub.findMany({ where: { OR: [{ websiteClubId: websiteId || 'no-test-club' }, { proClubId: extraId }] }, select: { id: true } });
    const ids = links.map(row => row.id);
    await prisma.$transaction([
      prisma.deviceSyncShift.deleteMany({ where: { clubId: { in: ids } } }),
      prisma.deviceSyncReceipt.deleteMany({ where: { clubId: { in: ids } } }),
      prisma.deviceSyncStaffSession.deleteMany({ where: { device: { clubId: { in: ids } } } }),
      prisma.deviceSyncStaff.deleteMany({ where: { clubId: { in: ids } } }),
      prisma.deviceSyncDevice.deleteMany({ where: { clubId: { in: ids } } }),
      prisma.deviceSyncClub.deleteMany({ where: { id: { in: ids } } }),
      prisma.proSubscription.deleteMany({ where: { ownerSupabaseId: ownerId } }),
      prisma.proClub.deleteMany({ where: { id: { in: [extraId, otherClubId] } } }),
      prisma.user.deleteMany({ where: { supabaseId: ownerId } }),
      prisma.club.deleteMany({ where: { id: websiteId || 'no-test-club' } }),
    ]);
    await prisma.$disconnect();
  }
}

main().catch(error => {
  console.error('Pro cloud PostgreSQL checks failed:', error instanceof Error ? error.message : 'Unknown error');
  process.exitCode = 1;
});
