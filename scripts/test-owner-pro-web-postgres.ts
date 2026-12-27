// The website's Pro pages (Staff, Shift report, Cloud backup, WhatsApp summary, Clubs, Sync conflicts) against the isolated local DEV database:
//   $env:DATABASE_URL = 'postgresql://...@127.0.0.1:35439/cue_sync_dev'; $env:DIRECT_URL = $env:DATABASE_URL
//   npx tsx scripts/test-owner-pro-web-postgres.ts
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { POST as signIn } from '../src/app/api/device-sync/owner/route';
import { POST as staffAction } from '../src/app/api/device-sync/staff/route';
import { GET as teamList, POST as teamWrite } from '../src/app/api/owner/team/route';
import { GET as shiftList, POST as closeShift } from '../src/app/api/owner/shifts/route';
import { GET as ownerSessions, POST as revokeSession } from '../src/app/api/owner/sessions/route';
import { PATCH as patchProfile } from '../src/app/api/owner/profile/route';
import { GET as listBackups, POST as createBackup } from '../src/app/api/owner/backups/route';
import { POST as restoreBackup } from '../src/app/api/owner/backups/[id]/restore/route';
import { GET as getSummary, PUT as saveSummary } from '../src/app/api/owner/summary/route';
import { GET as previewSummary } from '../src/app/api/owner/summary/preview/route';
import { POST as testSummary } from '../src/app/api/owner/summary/test/route';
import { GET as ownerClubs, POST as addClub } from '../src/app/api/owner/clubs/route';
import { POST as selectClub } from '../src/app/api/owner/clubs/select/route';
import { PATCH as patchClub } from '../src/app/api/pro/clubs/[id]/route';
import { GET as ownerConflicts } from '../src/app/api/owner/conflicts/route';
import { GET as ownerActivity } from '../src/app/api/owner/activity/route';
import { POST as deviceSync } from '../src/app/api/device-sync/route';
import { CLUB_COOKIE } from '../src/lib/club-choice';
import { entitlementOf } from '../src/lib/pro-auth';
import { webClub } from '../src/lib/web-club';
import { prisma } from '../src/lib/prisma';

async function main() {
  const db = new URL(process.env.DATABASE_URL ?? '');
  assert.ok(['localhost', '127.0.0.1'].includes(db.hostname) && ['35439', '55439'].includes(db.port) && db.pathname === '/cue_sync_dev',
    'Use the isolated localhost development database');
  const ownerId = randomUUID(), otherOwnerId = randomUUID(), staffUserId = randomUUID();
  const authOrigin = 'https://cue-auth-test.invalid';
  process.env.PIN_PEPPER = randomBytes(32).toString('hex');
  process.env.NEXT_PUBLIC_SUPABASE_URL = authOrigin;
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'local-integration-test';
  const tokens: Record<string, string> = { 'Bearer local-owner': ownerId, 'Bearer local-other': otherOwnerId, 'Bearer local-staff': staffUserId };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    assert.equal(url.origin, authOrigin, 'Only the local Supabase verification stub is expected');
    const id = tokens[new Headers(init?.headers).get('Authorization') ?? ''];
    return id ? Response.json({ id, email_confirmed_at: new Date().toISOString(), user_metadata: {} }) : Response.json({}, { status: 401 });
  };
  // Each request comes from its own address, so the per-caller rate limits never interfere with the checks.
  const request = (path: string, token: string | null, method = 'GET', body?: object, staffToken?: string, cookie?: string) => new Request('https://cue-api-test.invalid' + path, {
    method, headers: {
      'X-Forwarded-For': '198.51.100.' + Math.floor(Math.random() * 250 + 1), 'Content-Type': 'application/json',
      ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(staffToken ? { 'X-Cue-Staff-Token': staffToken } : {}),
      ...(cookie ? { Cookie: cookie } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const json = async (response: Response, status: number) => { assert.equal(response.status, status, `expected HTTP ${status}, got: ${await response.clone().text()}`); return response.json(); };
  const clubIds: string[] = [];
  try {
    const website = await prisma.club.create({ data: { name: 'Web Pro test club', city: '', waNumber: '' } });
    const otherWebsite = await prisma.club.create({ data: { name: 'Web Pro other club', city: '', waNumber: '' } });
    clubIds.push(website.id, otherWebsite.id);
    await prisma.user.create({ data: { supabaseId: ownerId, clubId: website.id, name: 'Web owner', phone: '+12025550123', role: 'owner' } });
    await prisma.user.create({ data: { supabaseId: staffUserId, clubId: website.id, name: 'Web staff', phone: '', role: 'staff' } });
    await prisma.user.create({ data: { supabaseId: otherOwnerId, clubId: otherWebsite.id, name: 'Other owner', phone: '', role: 'owner' } });
    for (const id of [ownerId, otherOwnerId]) {
      await prisma.proSubscription.create({ data: { ownerSupabaseId: id, planKey: 'pro_monthly', status: 'active', provider: 'stub', priceSnapshotRs: 2500, currentPeriodEnd: new Date(Date.now() + 86400000) } });
    }

    // The owner connects one phone, which creates the synced club and the owner's staff account in it.
    const deviceId = randomUUID();
    const phone = await json(await signIn(request('/api/device-sync/owner', 'local-owner', 'POST', { deviceId })), 200);

    // Who may call: signed-out 401, a website staff login 403, an owner whose club is not on the phones 409.
    assert.equal((await teamList(request('/api/owner/team', null))).status, 401);
    assert.equal((await teamList(request('/api/owner/team', 'local-staff'))).status, 403);
    assert.equal((await teamList(request('/api/owner/team', 'local-other'))).status, 409);
    assert.equal((await listBackups(request('/api/owner/backups', 'local-other'))).status, 409);

    // Staff: list, add, edit, remove. The phone's PIN directory sees the same person.
    const team = await json(await teamList(request('/api/owner/team', 'local-owner')), 200);
    assert.equal(team.clubId, phone.clubId);
    assert.ok(team.staff.some((row: { role: string }) => row.role === 'owner'));
    assert.equal((await teamWrite(request('/api/owner/team', 'local-owner', 'POST', { action: 'pin-login', staffId: 'x', pin: '0000' }))).status, 400);
    const created = await json(await teamWrite(request('/api/owner/team', 'local-owner', 'POST', { action: 'team-create', name: 'Web added staff', username: 'web-added', role: 'staff', pin: '3816' })), 201);
    const person = created.staff;
    assert.ok(!('pinHash' in person) && !('passwordHash' in person));
    const directory = await json(await staffAction(request('/api/device-sync/staff', phone.deviceToken, 'POST', { deviceId, action: 'pin-directory' })), 200);
    assert.ok(directory.staff.some((row: { id: string }) => row.id === person.id));
    assert.equal((await teamWrite(request('/api/owner/team', 'local-owner', 'POST', { action: 'team-create', name: 'Duplicate', username: 'web-added', role: 'staff', pin: '1111' }))).status, 409);
    const renamed = await json(await teamWrite(request('/api/owner/team', 'local-owner', 'POST', { action: 'team-update', staffId: person.id, name: 'Web renamed staff' })), 200);
    assert.equal(renamed.staff.name, 'Web renamed staff');
    const owner = team.staff.find((row: { role: string }) => row.role === 'owner');
    assert.equal((await teamWrite(request('/api/owner/team', 'local-owner', 'POST', { action: 'team-remove', staffId: owner.id }))).status, 404, 'the owner cannot be removed');
    assert.equal((await teamWrite(request('/api/owner/team', 'local-owner', 'POST', { action: 'team-remove', staffId: person.id }))).status, 200);
    assert.equal((await json(await teamList(request('/api/owner/team', 'local-owner')), 200)).staff.find((row: { id: string }) => row.id === person.id).disabled, true);
    const audit = await prisma.deviceSyncAccessAudit.findFirstOrThrow({ where: { clubId: phone.clubId, action: 'staff.removed', targetId: person.id } });
    assert.equal(audit.deviceId, null, 'a website change names no device');
    assert.equal(audit.actorId, owner.id, 'a website change is recorded under the owner');
    // The phone's own team actions still work after the shared code moved.
    assert.equal((await staffAction(request('/api/device-sync/staff', phone.deviceToken, 'POST', { deviceId, action: 'team-list' }, phone.staffToken))).status, 200);

    // Shift report.
    assert.ok(Array.isArray((await json(await shiftList(request('/api/owner/shifts', 'local-owner')), 200)).shifts));

    // A staff member signs in with a PIN on the phone, which starts a shift and a session.
    const shiftStaff = (await json(await teamWrite(request('/api/owner/team', 'local-owner', 'POST', { action: 'team-create', name: 'Shift staff', username: 'shift-staff', role: 'staff', pin: '4826' })), 201)).staff;
    const pinIn = await json(await staffAction(request('/api/device-sync/staff', phone.deviceToken, 'POST', { deviceId, action: 'pin-login', staffId: shiftStaff.id, pin: '4826' })), 200);
    const openShift = pinIn.shift;
    assert.equal(openShift.endedAt, null);
    assert.ok((await json(await shiftList(request('/api/owner/shifts', 'local-owner')), 200)).shifts.some((row: { id: string; endedAt: string | null }) => row.id === openShift.id && !row.endedAt));

    // Club name and city: the owner changes them on the website, or on the phone; a staff member cannot.
    const rename = (body: object, token = 'local-owner') => patchProfile(request('/api/owner/profile', token, 'PATCH', body));
    assert.equal((await rename({ name: 'x', city: 'Lahore' })).status, 400);
    assert.equal((await rename({ name: 'Good club', city: '' })).status, 400);
    assert.equal((await rename({ name: 'Good club', city: 'Lahore' }, 'local-staff')).status, 403);
    assert.deepEqual(await json(await rename({ name: '  Renamed web club ', city: 'Lahore' }), 200), { name: 'Renamed web club', city: 'Lahore' });
    const renamedClub = await prisma.club.findUniqueOrThrow({ where: { id: website.id } });
    assert.deepEqual([renamedClub.name, renamedClub.city], ['Renamed web club', 'Lahore']);
    assert.equal((await prisma.deviceSyncClub.findUniqueOrThrow({ where: { id: phone.clubId } })).name, 'Renamed web club', 'the phones see the new name');
    const profileAudit = await prisma.deviceSyncAccessAudit.findFirstOrThrow({ where: { clubId: phone.clubId, action: 'club.profile' }, orderBy: { createdAt: 'desc' } });
    assert.equal(profileAudit.actorId, owner.id);
    assert.equal((await staffAction(request('/api/device-sync/staff', phone.deviceToken, 'POST', { deviceId, action: 'profile-update', name: 'Staff rename', city: 'Lahore' }, pinIn.token))).status, 403, 'staff cannot rename the club');
    assert.equal((await staffAction(request('/api/device-sync/staff', phone.deviceToken, 'POST', { deviceId, action: 'profile-update', name: 'x', city: 'Lahore' }, phone.staffToken))).status, 400);
    await json(await staffAction(request('/api/device-sync/staff', phone.deviceToken, 'POST', { deviceId, action: 'profile-update', name: 'Phone renamed', city: 'Karachi' }, phone.staffToken)), 200);
    const phoneRenamed = await prisma.club.findUniqueOrThrow({ where: { id: website.id } });
    assert.deepEqual([phoneRenamed.name, phoneRenamed.city], ['Phone renamed', 'Karachi'], 'a rename on the phone reaches the website');

    // Where a staff member is signed in: the owner sees the phone and signs the person out of it.
    const where = (token = 'local-owner', id: string = shiftStaff.id) => ownerSessions(request('/api/owner/sessions?staffId=' + encodeURIComponent(id), token));
    const live = await json(await where(), 200);
    assert.equal(live.sessions.length, 1);
    assert.equal((await where('local-other')).status, 409);
    assert.equal((await where('local-owner', 'missing')).status, 404);
    const signOutPhone = (sessionId: unknown, token = 'local-owner') => revokeSession(request('/api/owner/sessions', token, 'POST', { sessionId }));
    assert.equal((await signOutPhone(live.sessions[0].id, 'local-other')).status, 409);
    assert.equal((await signOutPhone('nope')).status, 404);
    assert.deepEqual(await json(await signOutPhone(live.sessions[0].id), 200), { revoked: true });
    assert.deepEqual((await json(await where(), 200)).sessions, []);
    assert.notEqual((await staffAction(request('/api/device-sync/staff', phone.deviceToken, 'POST', { deviceId, action: 'shift-list' }, pinIn.token))).status, 200, 'the signed-out session no longer works');

    // The owner closes the open shift from the website, with the cash handed over; closing it again changes nothing.
    const close = (shiftId: unknown, cash: unknown, token = 'local-owner') => closeShift(request('/api/owner/shifts', token, 'POST', { shiftId, cashHandedOver: cash }));
    assert.equal((await close(openShift.id, -5)).status, 400);
    assert.equal((await close(openShift.id, 12.5)).status, 400);
    assert.equal((await close('nope', 100)).status, 404);
    assert.equal((await close(openShift.id, 100, 'local-other')).status, 409);
    assert.deepEqual(await json(await close(openShift.id, 4500), 200), { closed: true });
    assert.deepEqual(await json(await close(openShift.id, 9999), 200), { closed: false });
    const closedShift = await prisma.deviceSyncShift.findUniqueOrThrow({ where: { id: openShift.id } });
    assert.equal(closedShift.cashHandedOver, 4500);
    assert.ok(closedShift.endedAt);
    const closeAudit = await prisma.deviceSyncAccessAudit.findFirstOrThrow({ where: { clubId: phone.clubId, action: 'shift.closed', targetId: openShift.id } });
    assert.equal(closeAudit.actorId, owner.id);

    // The same from the owner's phone: the phone's sign-in list names each phone, and the owner closes someone else's shift there.
    const again = await json(await staffAction(request('/api/device-sync/staff', phone.deviceToken, 'POST', { deviceId, action: 'pin-login', staffId: shiftStaff.id, pin: '4826' })), 200);
    const signIns = await json(await staffAction(request('/api/device-sync/staff', phone.deviceToken, 'POST', { deviceId, action: 'sessions', staffId: shiftStaff.id }, phone.staffToken)), 200);
    assert.equal(typeof signIns.sessions[0].deviceName, 'string', 'each sign-in names its phone');
    const phoneClose = (token: string, cash: number) => staffAction(request('/api/device-sync/staff', phone.deviceToken, 'POST', { deviceId, action: 'shift-close-owner', shiftId: again.shift.id, cashHandedOver: cash }, token));
    assert.equal((await phoneClose(again.token, 100)).status, 403, 'staff cannot close the shift as the owner');
    assert.deepEqual(await json(await phoneClose(phone.staffToken, 700), 200), { closed: true });
    const phoneClosed = await prisma.deviceSyncAccessAudit.findFirstOrThrow({ where: { clubId: phone.clubId, action: 'shift.closed', targetId: again.shift.id } });
    assert.equal(phoneClosed.deviceId, deviceId, 'closed on the owner\'s phone');

    // Cloud backup: back up, list, a stale restore is refused, a current one replaces the records and keeps a copy first.
    const backup = (await json(await createBackup(request('/api/owner/backups', 'local-owner', 'POST')), 201)).backup;
    const listed = await json(await listBackups(request('/api/owner/backups', 'local-owner')), 200);
    assert.equal(listed.backups[0].id, backup.id);
    const restore = (revision: number, token = 'local-owner') => restoreBackup(
      request(`/api/owner/backups/${backup.id}/restore`, token, 'POST', { expectedRevision: revision }), { params: Promise.resolve({ id: backup.id }) });
    assert.equal((await restore(listed.revision, 'local-other')).status, 409);
    assert.equal((await restore(listed.revision + 5)).status, 409);
    const restored = await json(await restore(listed.revision), 200);
    assert.equal(restored.revision, listed.revision + 1);
    assert.ok(await prisma.proCloudBackup.findFirst({ where: { clubId: phone.clubId, kind: 'pre_restore' } }));

    // WhatsApp summary: read, save, a stale save is refused, preview and an owner test (recorded, not sent).
    const { settings } = await json(await getSummary(request('/api/owner/summary', 'local-owner')), 200);
    const next = { ...settings, enabled: true, sendAt: '23:15', recipients: [{ id: randomUUID(), name: 'Night manager', phone: '+12025550124', consent: true }] };
    const saved = await json(await saveSummary(request('/api/owner/summary', 'local-owner', 'PUT', next)), 200);
    assert.equal(saved.settings.sendAt, '23:15');
    assert.equal((await saveSummary(request('/api/owner/summary', 'local-owner', 'PUT', next))).status, 409);
    assert.equal(typeof (await json(await previewSummary(request('/api/owner/summary/preview', 'local-owner')), 200)).text, 'string');
    assert.equal((await json(await testSummary(request('/api/owner/summary/test', 'local-owner', 'POST')), 200)).status, 'dev-not-sent');

    // Clubs: the main club is shown until the owner adds or opens another one; the pick is a cookie that is checked on every read.
    const clubsBefore = await json(await ownerClubs(request('/api/owner/clubs', 'local-owner')), 200);
    assert.equal(clubsBefore.main.name, 'Phone renamed', 'the main club carries the name it was given on the phone');
    assert.equal(clubsBefore.current, null);
    assert.equal((await addClub(request('/api/owner/clubs', 'local-owner', 'POST', { name: 'x' }))).status, 400);
    // The club shown now has one table: a new club can start with a copy of it (new id, rates, game times; never bills).
    const mainRow = await prisma.deviceSyncClub.findUniqueOrThrow({ where: { id: phone.clubId } });
    const mainState = mainRow.state as unknown as { tables: unknown[]; durations: Record<string, number> };
    await prisma.deviceSyncClub.update({ where: { id: phone.clubId }, data: { state: { ...mainState, tables: [{ id: 'copy-me-table', name: 'Copy me', rates: { '6 Ball': 90, '10 Ball': 130, 'Full Frame': 240, Century: 440 }, ownerDeviceId: deviceId }], durations: { ...mainState.durations, '6 Ball': 480 } } as object } });
    const addedResponse = await addClub(request('/api/owner/clubs', 'local-owner', 'POST', { name: 'Second web club', city: 'Lahore', copyTables: true }));
    const added = (await json(addedResponse, 201)).club;
    assert.equal(added.cloudLinked, true);
    assert.ok(addedResponse.headers.get('Set-Cookie')?.startsWith(`${CLUB_COOKIE}=${added.id};`), 'the new club is shown straight away');
    assert.ok(addedResponse.headers.get('Set-Cookie')?.includes('HttpOnly'));
    const pick = `${CLUB_COOKIE}=${added.id}`;
    const extraSync = await prisma.deviceSyncClub.findUniqueOrThrow({ where: { proClubId: added.id } });
    const copied = extraSync.state as unknown as { tables: { id: string; name: string; rates: Record<string, number>; ownerDeviceId: string }[]; durations: Record<string, number>; logs: unknown[] };
    assert.deepEqual(copied.tables.map(t => [t.name, t.rates['10 Ball']]), [['Copy me', 130]], 'tables and rates are copied');
    assert.notEqual(copied.tables[0].id, 'copy-me-table', 'the copy gets its own table id');
    assert.equal(copied.durations['6 Ball'], 480, 'game times are copied');
    assert.deepEqual(copied.logs, [], 'bills are never copied');
    await prisma.deviceSyncClub.update({ where: { id: phone.clubId }, data: { state: mainRow.state as object } });
    assert.equal((await json(await ownerClubs(request('/api/owner/clubs', 'local-owner', 'GET', undefined, undefined, pick)), 200)).current, added.id);
    // With the pick, the Pro pages work on the new club, under the owner's own account in it.
    const extraTeam = await json(await teamList(request('/api/owner/team', 'local-owner', 'GET', undefined, undefined, pick)), 200);
    assert.equal(extraTeam.clubId, extraSync.id);
    assert.ok(extraTeam.staff.some((row: { role: string }) => row.role === 'owner'));
    assert.equal((await json(await teamList(request('/api/owner/team', 'local-owner')), 200)).clubId, phone.clubId, 'without the pick: the main club');
    // Another owner presenting this owner's club id gets nothing from it.
    assert.equal((await teamList(request('/api/owner/team', 'local-other', 'GET', undefined, undefined, pick))).status, 409);
    assert.equal((await selectClub(request('/api/owner/clubs/select', 'local-other', 'POST', { clubId: added.id }))).status, 404, 'another owner\'s club looks like no club');
    // The website pages decide the same way (webClub).
    const context = { clubId: website.id, userId: 'test', userRole: 'owner', userName: 'Web owner', supabaseId: ownerId };
    const shown = await webClub(context, added.id);
    assert.ok(shown.mode === 'synced' && shown.clubId === extraSync.id && shown.extra?.name === 'Second web club');
    const mainShown = await webClub(context, null);
    assert.ok(mainShown.mode === 'synced' && mainShown.clubId === phone.clubId && !mainShown.extra);
    // Picking: an extra club on the cloud, an unknown id (refused), and back to the main club (cookie cleared).
    const picked = await selectClub(request('/api/owner/clubs/select', 'local-owner', 'POST', { clubId: added.id }));
    assert.equal((await json(picked, 200)).current, added.id);
    assert.equal((await selectClub(request('/api/owner/clubs/select', 'local-owner', 'POST', { clubId: 'unknown-club-id' }))).status, 404);
    const back = await selectClub(request('/api/owner/clubs/select', 'local-owner', 'POST', { clubId: null }));
    assert.equal((await json(back, 200)).current, null);
    assert.ok(back.headers.get('Set-Cookie')?.includes('Max-Age=0'));
    // A phone opens the website's new club from Devices and gets that same cloud club.
    const extraPhone = await json(await signIn(request('/api/device-sync/owner', 'local-owner', 'POST', { deviceId: randomUUID(), proClubId: added.id })), 200);
    assert.equal(extraPhone.clubId, extraSync.id);
    assert.equal(extraPhone.clubExisted, true);
    // The plan's club limit holds on the website too.
    const limit = (await entitlementOf(ownerId)).limits.clubs;
    for (let n = 2; n < limit; n++) await json(await addClub(request('/api/owner/clubs', 'local-owner', 'POST', { name: 'Extra web club ' + n })), 201);
    const over = await addClub(request('/api/owner/clubs', 'local-owner', 'POST', { name: 'One club too many' }));
    assert.equal(over.status, 402);
    assert.equal((await over.json()).code, 'LIMIT_REACHED');
    // Archiving the picked club sends the website back to the main club.
    assert.equal((await patchClub(request(`/api/pro/clubs/${added.id}`, 'local-owner', 'PATCH', { archived: true }), { params: Promise.resolve({ id: added.id }) })).status, 200);
    assert.equal((await json(await teamList(request('/api/owner/team', 'local-owner', 'GET', undefined, undefined, pick)), 200)).clubId, phone.clubId);

    // Sync conflicts: a phone change made against an old copy is refused (409) and noted once; the owner's review on the phone settles it.
    const noConflicts = await json(await ownerConflicts(request('/api/owner/conflicts', 'local-owner')), 200);
    assert.deepEqual(noConflicts.waiting, []);
    const stale = { id: randomUUID(), deviceId, baseRevision: 0, occurredAt: new Date().toISOString(), offline: true,
      actor: { id: phone.session.user.id, name: phone.session.user.name, sessionId: phone.session.id },
      operation: { kind: 'start', tableId: 'table-from-phone', sessionId: randomUUID(), gameType: '6 Ball' } };
    const upload = () => deviceSync(request('/api/device-sync', phone.deviceToken, 'POST', { deviceId, protocol: 3, events: [stale] }, phone.staffToken));
    assert.equal((await upload()).status, 409);
    assert.equal((await upload()).status, 409, 'the phone retries the same change');
    assert.equal(await prisma.deviceSyncAccessAudit.count({ where: { clubId: phone.clubId, action: 'conflict.detected', targetId: stale.id } }), 1, 'noted once');
    const waiting = await json(await ownerConflicts(request('/api/owner/conflicts', 'local-owner')), 200);
    assert.equal(waiting.waiting.length, 1);
    assert.equal(waiting.waiting[0].deviceId, deviceId);
    assert.equal(waiting.waiting[0].count, 1);
    assert.deepEqual(waiting.waiting[0].kinds, ['start']);
    assert.equal((await ownerConflicts(request('/api/owner/conflicts', 'local-other'))).status, 409);
    const reviewed = await staffAction(request('/api/device-sync/staff', phone.deviceToken, 'POST',
      { deviceId, action: 'record-review', revision: 1, reason: 'Kept the cloud copy', archivedIds: [stale.id], retriedIds: [] }, phone.staffToken));
    assert.equal(reviewed.status, 200);
    const settled = await json(await ownerConflicts(request('/api/owner/conflicts', 'local-owner')), 200);
    assert.deepEqual(settled.waiting, []);
    assert.equal(settled.reviews[0].reason, 'Kept the cloud copy');
    assert.equal(settled.reviews[0].keptCloud, 1);
    assert.equal(settled.reviews[0].keptPhone, 0);

    // Activity trail: newest first, in plain words, with no change ids; another owner is refused.
    const activity = await json(await ownerActivity(request('/api/owner/activity', 'local-owner')), 200);
    assert.equal(activity.entries[0].label, 'Conflict review recorded');
    assert.match(activity.entries[0].summary, /Reason: Kept the cloud copy/);
    assert.match(activity.entries[0].summary, /Kept the cloud copy: 1 change/);
    assert.ok(activity.entries.some((entry: { label: string }) => entry.label === 'Change held for review'), 'the held change is on the trail');
    assert.ok(!JSON.stringify(activity).includes(stale.id), 'a change id is never shown');
    const olderThanAll = await json(await ownerActivity(request('/api/owner/activity?before=' + encodeURIComponent(activity.last), 'local-owner')), 200);
    assert.ok(olderThanAll.entries.every((entry: { id: string }) => entry.id !== activity.last), 'paging continues after the cursor');
    assert.equal((await ownerActivity(request('/api/owner/activity', 'local-other'))).status, 409);

    // A paused plan closes the Pro pages, with 402 so the website can say why.
    await prisma.proSubscription.update({ where: { ownerSupabaseId: ownerId }, data: { status: 'paused' } });
    assert.equal((await listBackups(request('/api/owner/backups', 'local-owner'))).status, 402);
    assert.equal((await getSummary(request('/api/owner/summary', 'local-owner'))).status, 402);
    assert.equal((await teamList(request('/api/owner/team', 'local-owner'))).status, 402);
    assert.equal((await ownerConflicts(request('/api/owner/conflicts', 'local-owner'))).status, 402);
    assert.equal((await ownerActivity(request('/api/owner/activity', 'local-owner'))).status, 402);
    assert.equal((await addClub(request('/api/owner/clubs', 'local-owner', 'POST', { name: 'Paused club' }))).status, 402);
    console.log('Website Pro PostgreSQL checks passed: access rules, staff add/edit/remove with audit, shifts, backup and restore, summary settings, preview and test, clubs add/pick/limit/archive with a phone opening the new club, sync conflicts noted and settled, activity trail, club rename from the website and the phone, staff sign-out from one phone, shift close with cash handed over, paused plan.');
  } finally {
    globalThis.fetch = originalFetch;
    const links = await prisma.deviceSyncClub.findMany({ where: { OR: [{ websiteClubId: { in: clubIds.length ? clubIds : ['no-test-club'] } }, { proClub: { ownerSupabaseId: { in: [ownerId, otherOwnerId] } } }] }, select: { id: true } });
    const ids = links.map(row => row.id);
    await prisma.$transaction([
      prisma.proSummaryDelivery.deleteMany({ where: { clubId: { in: ids } } }),
      prisma.proCloudBackup.deleteMany({ where: { clubId: { in: ids } } }),
      prisma.deviceSyncAccessAudit.deleteMany({ where: { clubId: { in: ids } } }),
      prisma.deviceSyncShift.deleteMany({ where: { clubId: { in: ids } } }),
      prisma.deviceSyncReceipt.deleteMany({ where: { clubId: { in: ids } } }),
      prisma.deviceSyncStaffSession.deleteMany({ where: { device: { clubId: { in: ids } } } }),
      prisma.deviceSyncStaff.deleteMany({ where: { clubId: { in: ids } } }),
      prisma.deviceSyncDevice.deleteMany({ where: { clubId: { in: ids } } }),
      prisma.deviceSyncClub.deleteMany({ where: { id: { in: ids } } }),
      prisma.proClub.deleteMany({ where: { ownerSupabaseId: { in: [ownerId, otherOwnerId] } } }),
      prisma.proSubscription.deleteMany({ where: { ownerSupabaseId: { in: [ownerId, otherOwnerId] } } }),
      prisma.user.deleteMany({ where: { supabaseId: { in: [ownerId, otherOwnerId, staffUserId] } } }),
      prisma.club.deleteMany({ where: { id: { in: clubIds.length ? clubIds : ['no-test-club'] } } }),
    ]);
    await prisma.$disconnect();
  }
}

main().catch(error => {
  console.error('Website Pro PostgreSQL checks failed:', error instanceof Error ? error.message : 'Unknown error');
  // Which check failed: the lines of the stack that are in this file (the first is the helper, the next is the check).
  if (error instanceof Error) console.error((error.stack?.split('\n').filter(line => line.includes('test-owner-pro-web-postgres')).slice(0, 3).map(line => line.trim()).join('\n')) || '(unknown line)');
  process.exitCode = 1;
});
