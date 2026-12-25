// The website's Pro pages (Staff, Shift report, Cloud backup, WhatsApp summary) against the isolated local DEV database:
//   $env:DATABASE_URL = 'postgresql://...@127.0.0.1:35439/cue_sync_dev'; $env:DIRECT_URL = $env:DATABASE_URL
//   npx tsx scripts/test-owner-pro-web-postgres.ts
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { POST as signIn } from '../src/app/api/device-sync/owner/route';
import { POST as staffAction } from '../src/app/api/device-sync/staff/route';
import { GET as teamList, POST as teamWrite } from '../src/app/api/owner/team/route';
import { GET as shiftList } from '../src/app/api/owner/shifts/route';
import { GET as listBackups, POST as createBackup } from '../src/app/api/owner/backups/route';
import { POST as restoreBackup } from '../src/app/api/owner/backups/[id]/restore/route';
import { GET as getSummary, PUT as saveSummary } from '../src/app/api/owner/summary/route';
import { GET as previewSummary } from '../src/app/api/owner/summary/preview/route';
import { POST as testSummary } from '../src/app/api/owner/summary/test/route';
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
  const request = (path: string, token: string | null, method = 'GET', body?: object, staffToken?: string) => new Request('https://cue-api-test.invalid' + path, {
    method, headers: {
      'X-Forwarded-For': '198.51.100.' + Math.floor(Math.random() * 250 + 1), 'Content-Type': 'application/json',
      ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(staffToken ? { 'X-Cue-Staff-Token': staffToken } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const json = async (response: Response, status: number) => { assert.equal(response.status, status, `expected HTTP ${status}`); return response.json(); };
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

    // A paused plan closes the Pro pages, with 402 so the website can say why.
    await prisma.proSubscription.update({ where: { ownerSupabaseId: ownerId }, data: { status: 'paused' } });
    assert.equal((await listBackups(request('/api/owner/backups', 'local-owner'))).status, 402);
    assert.equal((await getSummary(request('/api/owner/summary', 'local-owner'))).status, 402);
    assert.equal((await teamList(request('/api/owner/team', 'local-owner'))).status, 402);
    console.log('Website Pro PostgreSQL checks passed: access rules, staff add/edit/remove with audit, shifts, backup and restore, summary settings, preview and test, paused plan.');
  } finally {
    globalThis.fetch = originalFetch;
    const links = await prisma.deviceSyncClub.findMany({ where: { websiteClubId: { in: clubIds.length ? clubIds : ['no-test-club'] } }, select: { id: true } });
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
      prisma.proSubscription.deleteMany({ where: { ownerSupabaseId: { in: [ownerId, otherOwnerId] } } }),
      prisma.user.deleteMany({ where: { supabaseId: { in: [ownerId, otherOwnerId, staffUserId] } } }),
      prisma.club.deleteMany({ where: { id: { in: clubIds.length ? clubIds : ['no-test-club'] } } }),
    ]);
    await prisma.$disconnect();
  }
}

main().catch(error => {
  console.error('Website Pro PostgreSQL checks failed:', error instanceof Error ? error.message : 'Unknown error');
  process.exitCode = 1;
});
