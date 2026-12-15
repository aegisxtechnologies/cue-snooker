// Runs the owner console (/admin) against the isolated development Postgres with a fake Supabase sign-in.
//   $env:DATABASE_URL = 'postgresql://...@127.0.0.1:35439/cue_sync_dev'; $env:DIRECT_URL = $env:DATABASE_URL
//   pnpm exec tsx scripts/test-admin-console-postgres.ts [--screens]
// Nothing is left behind: fixture rows are deleted and the plan table is put back as it was.
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import type { AddressInfo } from 'node:net';
import { resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { clubDay } from '../src/core/accounting';
import { DEFAULT_PLANS } from '../src/core/entitlements';
import { prisma } from '../src/lib/prisma';

const DAY = 86_400_000;
const require = createRequire(import.meta.url);
const cookieName = 'sb-127-auth-token';
const adminEmail = 'admin@fixture.example';

async function main() {
  const db = new URL(process.env.DATABASE_URL ?? '');
  assert.ok(['localhost', '127.0.0.1'].includes(db.hostname) && ['35439', '55439'].includes(db.port) && db.pathname === '/cue_sync_dev',
    'Use the isolated localhost development database');

  const identity = (name: string) => ({ id: randomUUID(), email: name + '@fixture.example', aud: 'authenticated', role: 'authenticated',
    app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString(), email_confirmed_at: new Date().toISOString() });
  const admin = identity('admin'), clubOwner = identity('owner'), otherOwner = identity('other'), lateOwner = identity('late');
  const localUsers = new Map<string, ReturnType<typeof identity>>();
  const cookie = (user: ReturnType<typeof identity>) => {
    const exp = Math.floor(Date.now() / 1000) + 3600;
    const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
    const access_token = part({ alg: 'HS256', typ: 'JWT' }) + '.' + part({ sub: user.id, exp, aud: 'authenticated' }) + '.fixture';
    localUsers.set(access_token, user);
    return 'base64-' + part({ access_token, refresh_token: 'development-fixture', expires_at: exp, expires_in: 3600, token_type: 'bearer', user });
  };
  const adminSession = cookie(admin), ownerSession = cookie(clubOwner);
  const auth = createServer((request, response) => {
    const user = localUsers.get(request.headers.authorization?.replace(/^Bearer /, '') ?? '');
    const allowed = request.url === '/auth/v1/user' && user;
    response.writeHead(allowed ? 200 : 401, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify(allowed ? user : { message: 'Unauthorized' }));
  });
  auth.listen(0, '127.0.0.1');
  await once(auth, 'listening');
  const authPort = (auth.address() as AddressInfo).port;
  const webPort = Number(process.env.CUE_ADMIN_TEST_PORT ?? 33127);
  const origin = 'http://127.0.0.1:' + webPort;
  let child: ChildProcess | undefined;
  let output = '';
  const websiteIds: string[] = [], ownerIds = [clubOwner.id, otherOwner.id, lateOwner.id];
  const originalPlans = await prisma.proPlan.findMany();
  const originalSwitches = await prisma.platformSwitch.findMany();
  const originalMethods = await prisma.paymentMethodSetting.findMany();
  const originalTerritories = await prisma.consoleTerritory.findMany();
  const originalLocations = await prisma.clubLocation.findMany();
  const originalConsoleSettings = await prisma.consoleSetting.findMany();
  const startedAt = new Date();

  try {
    const createWebsite = async (user: ReturnType<typeof identity>, name: string, city: string, subscription: Record<string, unknown>) => {
      const site = await prisma.club.create({ data: { name, city, waNumber: '' } });
      websiteIds.push(site.id);
      await prisma.user.create({ data: { supabaseId: user.id, name: 'Fixture Owner', phone: '', role: 'owner', clubId: site.id } });
      await prisma.proSubscription.create({ data: { ownerSupabaseId: user.id, planKey: 'pro_monthly', status: 'active', provider: 'manual',
        priceSnapshotRs: 2500, ...subscription } as never });
      return site.id;
    };
    const oldEnd = new Date(Date.now() + 3 * DAY);
    const mainClub = await createWebsite(clubOwner, 'Crystal Cue Club', 'Karachi', { currentPeriodEnd: oldEnd });
    const otherClubId = await createWebsite(otherOwner, 'Royal Snooker Lounge', 'Lahore', { currentPeriodEnd: new Date(Date.now() + 20 * DAY) });
    await createWebsite(lateOwner, 'Late Payer Club', 'Karachi', { currentPeriodEnd: new Date(Date.now() - 3 * DAY) });

    // The plan table must hold the three plans for payments to price against.
    if (!originalPlans.length) await prisma.proPlan.createMany({ data: DEFAULT_PLANS.map(plan => ({ ...plan })) });

    child = spawn(process.execPath, [require.resolve('next/dist/bin/next'), 'dev', '-H', '127.0.0.1', '-p', String(webPort)], {
      env: { ...process.env, NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:' + authPort, NEXT_PUBLIC_SUPABASE_ANON_KEY: 'local-admin-test',
        NEXT_TELEMETRY_DISABLED: '1', BILLING_PROVIDER: 'manual', SUPER_ADMIN_EMAIL: adminEmail },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    for (const stream of [child.stdout, child.stderr]) stream?.on('data', chunk => { output = (output + String(chunk)).slice(-6000); });
    const call = (path: string, init: RequestInit & { session?: string } = {}) => fetch(origin + path, {
      redirect: 'manual', ...init, headers: { ...(init.session ? { Cookie: cookieName + '=' + init.session } : {}), ...(init.headers as Record<string, string> | undefined) },
      signal: AbortSignal.timeout(90_000),
    });
    const json = (body: unknown, extra: Record<string, string> = {}) => ({ method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json', ...extra } });
    let ready = false;
    for (let i = 0; i < 60 && !ready; i++) {
      if (child.exitCode !== null) break;
      try { ready = (await call('/api/admin/overview')).status === 401; } catch { /* server is starting */ }
      if (!ready) await delay(500);
    }
    assert.ok(ready, 'The Next.js fixture server must start');

    // Access: only the configured super admin gets in.
    assert.equal((await call('/api/admin/overview')).status, 401);
    assert.equal((await call('/api/admin/overview', { session: ownerSession })).status, 401, 'A club owner is not the super admin');
    assert.equal((await call('/api/admin/overview', { session: adminSession })).status, 200);
    const plansUrl = '/api/admin/plans', put = (body: unknown, extra: Record<string, string> = {}, session = adminSession) =>
      call(plansUrl, { ...json(body, extra), method: 'PUT', session });
    const monthly = { key: 'pro_monthly', priceRs: 2500, maxClubs: 3, maxDevices: 5, maxStaff: 10, trialDays: 14, active: true };
    assert.equal((await put({ plans: [monthly] }, {}, '')).status, 401);
    assert.equal((await put({ plans: [monthly] }, {}, ownerSession)).status, 401);

    // Pages render for the super admin and show the fixture clubs.
    for (const [path, heading, mustContain] of [
      ['/admin', 'Overview', ''], ['/admin/clubs', 'Clubs', 'Royal Snooker Lounge'], ['/admin/revenue', 'Revenue', ''],
      ['/admin/plans', 'Plans and pricing', 'Pro monthly'], ['/admin/clubs/' + mainClub, 'Crystal Cue Club', 'Crystal Cue Club'],
      ['/admin/settings', 'Settings', 'Pro sign-ups open'], ['/admin/settings/payments', 'Payment details', 'Account number'],
      ['/admin/areas', 'Areas', 'Karachi'], ['/admin/map', 'Map', 'Karachi'], ['/admin/health', 'App health', 'Announcement to clubs'],
      ['/admin/growth', 'Growth', 'Leads pipeline'], ['/admin/support', 'Support', ''],
    ]) {
      const response = await call(path, { session: adminSession });
      assert.equal(response.status, 200, path);
      const html = await response.text();
      assert.match(html, new RegExp('<h1[^>]*>(?:<[^>]+>)*' + heading), path);
      if (mustContain) assert.ok(html.includes(mustContain), path + ' shows ' + mustContain);
    }
    const clubsCsv = await call('/api/admin/clubs/export', { session: adminSession });
    assert.equal(clubsCsv.status, 200);
    assert.match(await clubsCsv.text(), /Crystal Cue Club/);
    assert.equal((await call('/api/admin/clubs/export')).status, 401);
    assert.equal((await call('/api/admin/revenue/export', { session: adminSession })).status, 200);
    const overview = await (await call('/api/admin/overview', { session: adminSession })).json();
    assert.equal(typeof overview, 'object', 'Overview responds with data');

    // Plans: validation, request checks, saving, audit, and the empty-table path.
    assert.equal((await put({ plans: [{ ...monthly, priceRs: -5 }] })).status, 400);
    assert.equal((await put({ plans: [{ ...monthly, key: 'free' }] })).status, 400);
    assert.equal((await put({ plans: [monthly] }, { Origin: 'https://evil.example' })).status, 403);
    assert.equal((await call(plansUrl, { method: 'PUT', body: '{}', headers: { 'Content-Type': 'text/plain' }, session: adminSession })).status, 415);
    assert.equal((await call(plansUrl, { method: 'PUT', body: 'x'.repeat(5000), headers: { 'Content-Type': 'application/json' }, session: adminSession })).status, 413);
    const before = await prisma.proPlan.findUniqueOrThrow({ where: { key: 'pro_monthly' } });
    const untouched = await put({ plans: [{ ...monthly, priceRs: before.priceRs, maxClubs: before.maxClubs, maxDevices: before.maxDevices, maxStaff: before.maxStaff, trialDays: before.trialDays, active: before.active }] });
    assert.equal((await untouched.json()).changed, 0, 'An unchanged save writes nothing');
    const newPrice = before.priceRs + 500;
    const saved = await put({ plans: [{ key: 'pro_monthly', priceRs: newPrice, maxClubs: before.maxClubs, maxDevices: before.maxDevices, maxStaff: before.maxStaff, trialDays: 7, active: before.active }] });
    assert.equal(saved.status, 200);
    const after = await prisma.proPlan.findUniqueOrThrow({ where: { key: 'pro_monthly' } });
    assert.equal(after.priceRs, newPrice);
    assert.equal(after.trialDays, 7);
    assert.equal(after.updatedBy, adminEmail);
    const planAudit = await prisma.auditLog.findFirst({ where: { action: 'UPDATE_PLANS', actorEmail: adminEmail, createdAt: { gte: startedAt } } });
    assert.ok(planAudit?.details?.includes('price Rs'), 'Saving plans writes an audit row');
    const rendered = await (await call('/admin/plans', { session: adminSession })).text();
    assert.ok(rendered.includes('value="' + newPrice + '"'), 'The page shows the saved price');
    // Existing subscribers keep the price they signed up at.
    assert.equal((await prisma.proSubscription.findUniqueOrThrow({ where: { ownerSupabaseId: clubOwner.id } })).priceSnapshotRs, 2500);
    // Taking every Pro plan off sale is refused and changes nothing.
    assert.equal((await put({ plans: [{ ...monthly, active: false }, { ...monthly, key: 'pro_yearly', priceRs: 25000, active: false }] })).status, 400);
    assert.equal((await prisma.proPlan.findUniqueOrThrow({ where: { key: 'pro_monthly' } })).active, before.active);

    // Settings: switches are validated, saved and audited; payment details keep numbers out of the audit log.
    const switchPut = (body: unknown, session = adminSession, extra: Record<string, string> = {}) => call('/api/admin/settings/switches', { ...json(body, extra), method: 'PUT', session });
    assert.equal((await switchPut({ key: 'proSignups', enabled: false }, ownerSession)).status, 401);
    assert.equal((await switchPut({ key: 'maintenance', enabled: true })).status, 400);
    assert.equal((await switchPut({ key: 'proSignups', enabled: 'no' })).status, 400);
    assert.equal((await switchPut({ key: 'proSignups', enabled: false }, adminSession, { Origin: 'https://evil.example' })).status, 403);
    assert.equal((await switchPut({ key: 'proSignups', enabled: false })).status, 200);
    assert.equal((await prisma.platformSwitch.findUniqueOrThrow({ where: { key: 'proSignups' } })).enabled, false);
    assert.equal((await (await switchPut({ key: 'proSignups', enabled: false })).json()).changed, false, 'Saving the same state writes no second audit row');
    assert.equal(await prisma.auditLog.count({ where: { action: 'UPDATE_SWITCH', actorEmail: adminEmail, createdAt: { gte: startedAt } } }), 1);
    assert.equal((await switchPut({ key: 'proSignups', enabled: true })).status, 200);
    const settingsHtml = await (await call('/admin/settings', { session: adminSession })).text();
    assert.ok(settingsHtml.includes('Turned Pro sign-ups open'), 'The audit log on Settings lists the change');

    const methods = { enabled: true, number: '03001234567', title: 'Fixture Title' };
    const details = { whatsappNumber: '03111234567', messageTemplate: 'Hi, I paid Rs {amount} for {club}. Code {code}.',
      easypaisa: methods, jazzcash: { enabled: false, number: '', title: '' }, bank: { enabled: false, bank: '', title: '', iban: '' } };
    const payPut = (body: unknown, session = adminSession) => call('/api/admin/payment-settings', { ...json(body), method: 'PUT', session });
    assert.equal((await payPut(details, ownerSession)).status, 401);
    assert.equal((await payPut({ ...details, easypaisa: { ...methods, number: '12345' } })).status, 400);
    assert.equal((await payPut({ ...details, bank: { enabled: true, bank: '', title: '', iban: '' } })).status, 400);
    assert.equal((await payPut({ ...details, messageTemplate: 'Send {password} now' })).status, 400);
    const savedDetails = await payPut(details);
    assert.equal(savedDetails.status, 200, output);
    assert.ok((await savedDetails.json()).changed > 0);
    const stored = await prisma.paymentMethodSetting.findUniqueOrThrow({ where: { key: 'easypaisa' } });
    assert.equal(stored.enabled, true);
    assert.equal((stored.data as { number: string }).number, '03001234567');
    const detailAudit = await prisma.auditLog.findFirst({ where: { action: 'UPDATE_PAYMENT_DETAILS', actorEmail: adminEmail, createdAt: { gte: startedAt } } });
    assert.ok(detailAudit?.details.includes('4567'), 'The audit row names the last 4 digits');
    assert.ok(!detailAudit?.details.includes('03001234567') && !detailAudit?.details.includes('03111234567'), 'The audit row never holds a whole number');
    assert.equal((await (await payPut(details)).json()).changed, 0, 'An unchanged save writes nothing');
    assert.ok((await (await call('/admin/settings/payments', { session: adminSession })).text()).includes('03001234567'), 'The form shows the saved number to the admin');

    // Areas and Map: territories and positions are validated, saved and audited.
    const areaPut = (body: unknown, session = adminSession) => call('/api/admin/areas', { ...json(body), method: 'PUT', session });
    assert.equal((await areaPut({ city: 'Karachi', target: 100, rep: 'Ali' }, ownerSession)).status, 401);
    assert.equal((await areaPut({ city: 'Karachi', target: -4, rep: 'Ali' })).status, 400);
    assert.equal((await areaPut({ city: 'Karachi', target: 100, rep: 'Ali Raza' })).status, 200);
    const territory = await prisma.consoleTerritory.findUniqueOrThrow({ where: { city: 'Karachi' } });
    assert.deepEqual([territory.target, territory.rep, territory.updatedBy], [100, 'Ali Raza', adminEmail]);
    assert.ok((await (await call('/admin/areas', { session: adminSession })).text()).includes('Ali Raza'), 'The Areas page shows the saved rep');
    assert.ok(await prisma.auditLog.findFirst({ where: { action: 'UPDATE_TERRITORY', actorEmail: adminEmail } }), 'Saving a territory writes an audit row');
    const locationPut = (body: unknown, session = adminSession) => call('/api/admin/locations', { ...json(body), method: 'PUT', session });
    assert.equal((await locationPut({ clubKey: mainClub, lat: 24.81, lng: 67.03, area: 'Clifton' }, ownerSession)).status, 401);
    assert.equal((await locationPut({ clubKey: mainClub, lat: 67.03, lng: 24.81, area: 'Swapped' })).status, 400, 'A swapped latitude and longitude is refused');
    assert.equal((await locationPut({ clubKey: randomUUID(), lat: 24.81, lng: 67.03, area: '' })).status, 404);
    assert.equal((await locationPut({ clubKey: mainClub, lat: 24.81, lng: 67.03, area: 'Clifton' })).status, 200);
    assert.equal((await prisma.clubLocation.findUniqueOrThrow({ where: { clubKey: mainClub } })).area, 'Clifton');
    const mapHtml = await (await call('/admin/map?city=Karachi', { session: adminSession })).text();
    assert.ok(mapHtml.includes('Clifton'), 'The Map page lists the saved area');
    assert.ok(await prisma.auditLog.findFirst({ where: { action: 'SET_LOCATION', actorEmail: adminEmail, targetClubId: mainClub } }), 'Placing a club writes an audit row');

    // App health: version floor, announcements and the public app config.
    const send = (path: string, body: unknown, method = 'PUT', session = adminSession) => call(path, { ...json(body), method, session });
    assert.equal((await send('/api/admin/health/min-version', { version: '1.3.2' }, 'PUT', ownerSession)).status, 401);
    assert.equal((await send('/api/admin/health/min-version', { version: 'soon' })).status, 400);
    assert.equal((await send('/api/admin/health/min-version', { version: '1.3.2' })).status, 200);
    assert.equal((await prisma.consoleSetting.findUniqueOrThrow({ where: { key: 'minAppVersion' } })).value, '1.3.2');
    const configUrl = '/api/app/config?pro=0&city=Lahore&version=';
    const oldApp = await (await call(configUrl + '1.3.0')).json();
    assert.equal(oldApp.updateRequired, true);
    assert.equal((await (await call(configUrl + '1.4.0')).json()).updateRequired, false);
    assert.equal((await send('/api/admin/health/announcements', { message: '', audience: 'all' }, 'POST')).status, 400);
    assert.equal((await send('/api/admin/health/announcements', { message: 'Fixture notice', audience: 'city', city: 'lahore' }, 'POST', ownerSession)).status, 401);
    const posted = await send('/api/admin/health/announcements', { message: 'Fixture notice', audience: 'city', city: 'lahore' }, 'POST');
    assert.equal(posted.status, 200);
    const announcementId = (await posted.json()).id as string;
    assert.equal((await (await call(configUrl + '1.4.0')).json()).announcements.some((a: { message: string }) => a.message === 'Fixture notice'), true, 'A Lahore club sees the Lahore notice');
    assert.equal((await (await call('/api/app/config?pro=0&city=Karachi&version=1.4.0')).json()).announcements.some((a: { message: string }) => a.message === 'Fixture notice'), false, 'A Karachi club does not');
    assert.equal((await send('/api/admin/health/announcements', { id: announcementId })).status, 200);
    assert.equal((await send('/api/admin/health/announcements', { id: announcementId })).status, 404, 'An ended announcement cannot be ended twice');
    assert.equal((await (await call(configUrl + '1.4.0')).json()).announcements.some((a: { message: string }) => a.message === 'Fixture notice'), false, 'An ended notice stops showing');
    assert.ok((await (await call('/admin/health', { session: adminSession })).text()).includes('Fixture notice'), 'The page lists the announcement');

    // Growth: leads are validated, saved, moved and imported; the audit log records each.
    assert.equal((await send('/api/admin/leads', { name: 'Cue Zone', city: 'rawalpindi' }, 'POST', ownerSession)).status, 401);
    assert.equal((await send('/api/admin/leads', { name: 'X' }, 'POST')).status, 400);
    const leadRes = await send('/api/admin/leads', { name: 'Fixture Lead', city: 'rawalpindi', area: 'Chaklala', rep: 'Abdullah' }, 'POST');
    assert.equal(leadRes.status, 200);
    const leadId = (await leadRes.json()).id as string;
    assert.equal((await prisma.consoleLead.findUniqueOrThrow({ where: { id: leadId } })).city, 'Rawalpindi');
    assert.equal((await send('/api/admin/leads', { id: leadId, stage: 'nope' })).status, 400);
    assert.equal((await send('/api/admin/leads', { id: randomUUID(), stage: 'won' })).status, 404);
    assert.equal((await send('/api/admin/leads', { id: leadId, stage: 'on_trial' })).status, 200);
    assert.equal((await prisma.consoleLead.findUniqueOrThrow({ where: { id: leadId } })).stage, 'on_trial');
    const imported = await (await send('/api/admin/leads/import', { csv: 'name,city,stage\nFixture Lead,Rawalpindi,\nImported One,Lahore,demo\nBad Row,Lahore,perhaps' }, 'POST')).json();
    assert.deepEqual([imported.imported, imported.skippedTotal], [1, 2], 'One new club imported; a repeat and a bad stage skipped');
    assert.equal((await send('/api/admin/leads/import', { csv: 'city\nLahore' }, 'POST')).status, 400);
    assert.ok((await (await call('/admin/growth', { session: adminSession })).text()).includes('Fixture Lead'), 'The board lists the lead');

    // Support: a request, a reply, a status change, and the audited read-only view.
    const opened = await send('/api/admin/support/thread', { clubId: mainClub, subject: 'Cracked tablet screen', body: 'Can I use my phone?' }, 'PATCH');
    assert.equal(opened.status, 200, output);
    const ticketId = (await opened.json()).id as string;
    assert.equal((await send('/api/admin/support/thread', { clubId: mainClub, subject: 'Cracked tablet screen', body: 'x' }, 'PATCH', ownerSession)).status, 401);
    assert.equal((await send('/api/admin/support/thread', { ticketId, author: 'admin', body: 'Yes, sign in on your phone.' }, 'POST')).status, 200);
    assert.equal((await prisma.supportTicket.findUniqueOrThrow({ where: { id: ticketId } })).status, 'in_progress', 'The first reply moves an open request to in progress');
    assert.equal((await send('/api/admin/support/thread', { ticketId, author: 'robot', body: 'x' }, 'POST')).status, 400);
    assert.equal((await send('/api/admin/support/thread', { ticketId, status: 'closed' })).status, 400);
    assert.equal((await send('/api/admin/support/thread', { ticketId, status: 'resolved' })).status, 200);
    assert.equal(await prisma.supportMessage.count({ where: { ticketId } }), 2);
    assert.ok((await (await call('/admin/support?ticket=' + ticketId, { session: adminSession })).text()).includes('Yes, sign in on your phone.'), 'The page shows the conversation');
    const views = () => prisma.auditLog.count({ where: { action: 'VIEW_AS_OWNER', actorEmail: adminEmail, createdAt: { gte: startedAt } } });
    assert.equal(await views(), 0);
    const denied = await call('/admin/clubs/' + mainClub + '/view', { session: ownerSession });
    assert.notEqual(denied.status, 200, 'A club owner cannot use View as owner');
    assert.equal(await views(), 0, 'A refused view writes nothing');
    assert.equal((await call('/admin/clubs/' + mainClub + '/view', { session: adminSession })).status, 200);
    assert.equal(await views(), 1, 'Opening View as owner writes one audit row');
    assert.equal((await call('/admin/clubs/' + mainClub + '/view', { session: adminSession })).status, 200);
    assert.equal(await views(), 2, 'Every open writes another');
    assert.equal((await call('/admin/clubs/' + randomUUID() + '/view', { session: adminSession })).status, 404);
    assert.equal(await views(), 2, 'An unknown club writes nothing');

    // Free-app sharing: needs a sign-in, stores only the allowed fields, and turning it off deletes them.
    const ownerToken = JSON.parse(Buffer.from(ownerSession.replace(/^base64-/, ''), 'base64url').toString()).access_token as string;
    const share = (body: unknown, token?: string) => call('/api/owner/share', { method: 'PUT', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) } });
    const shared = { share: true, clubName: 'Fixture Free Club', city: 'lahore', area: 'DHA', tables: 4, billsPerDay: 12.3, appVersion: '' };
    assert.equal((await share(shared)).status, 401, 'Sharing needs a sign-in');
    assert.equal((await share({ ...shared, city: '' }, ownerToken)).status, 400);
    assert.equal(await prisma.ownerShare.count({ where: { ownerSupabaseId: clubOwner.id } }), 0, 'Nothing is stored until the owner shares');
    assert.equal((await share(shared, ownerToken)).status, 200);
    const sharedRow = await prisma.ownerShare.findUniqueOrThrow({ where: { ownerSupabaseId: clubOwner.id } });
    assert.deepEqual([sharedRow.shareUsage, sharedRow.city, sharedRow.area, sharedRow.tables, sharedRow.billsPerDay], [true, 'Lahore', 'DHA', 4, 12.3]);
    assert.equal((await share({ ...shared, area: 'Gulberg' }, ownerToken)).status, 200, 'Sharing again updates the same row');
    assert.equal(await prisma.ownerShare.count({ where: { ownerSupabaseId: clubOwner.id } }), 1);
    assert.equal((await share({ share: false }, ownerToken)).status, 200);
    assert.equal(await prisma.ownerShare.count({ where: { ownerSupabaseId: clubOwner.id } }), 0, 'Turning it off deletes what was shared');

    // Hardening: the older club routes refuse other sites and bad values, the removed routes are gone, and the public config is rate limited.
    assert.equal((await send('/api/admin/clubs/' + mainClub, { suspended: false }, 'PUT')).status, 200);
    assert.equal((await call('/api/admin/clubs/' + mainClub, { ...json({ suspended: true }, { Origin: 'https://evil.example' }), method: 'PUT', session: adminSession })).status, 403, 'Another site cannot suspend a club');
    assert.equal((await call('/api/admin/clubs/' + mainClub, { method: 'PUT', body: '{"suspended":true}', headers: { 'Content-Type': 'text/plain' }, session: adminSession })).status, 415);
    assert.equal((await send('/api/admin/clubs/' + mainClub, { plan: 'platinum' }, 'PUT')).status, 400);
    assert.equal((await send('/api/admin/clubs/' + mainClub, { suspended: 'yes' }, 'PUT')).status, 400);
    assert.equal((await prisma.club.findUniqueOrThrow({ where: { id: mainClub } })).suspended, false, 'Refused requests changed nothing');
    assert.equal((await send('/api/admin/clubs/' + mainClub + '/reset-password', { password: 'short' }, 'POST')).status, 400);
    assert.equal((await call('/api/admin/clubs/' + mainClub + '/reset-password', { ...json({ password: 'long-enough-1' }, { Origin: 'https://evil.example' }), session: adminSession })).status, 403);
    assert.equal((await call('/api/admin/support', { ...json({ clubId: mainClub, subject: 'Anyone can file this' }) })).status, 404, 'The unauthenticated ticket route is gone');
    assert.equal((await call('/api/admin/announcements')).status, 404, 'The file-based announcements route is gone');
    let limited = 0;
    for (let i = 0; i < 130; i++) if ((await call('/api/app/config?version=1.0.0')).status === 429) limited++;
    assert.ok(limited > 0, 'The public config endpoint is rate limited');

    // Owner support: an owner sees only their own club's requests, replies reach the console, and replying reopens a resolved one.
    const supportCall = (method: string, body?: unknown, token?: string) => call('/api/owner/support', { method, ...(body ? { body: JSON.stringify(body) } : {}), headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) } });
    assert.equal((await supportCall('GET')).status, 401);
    const mine = await (await supportCall('GET', undefined, ownerToken)).json();
    assert.equal(mine.tickets.length, 1);
    assert.deepEqual(mine.tickets[0].messages.map((m: { author: string }) => m.author), ['owner', 'admin'], 'The owner sees the admin reply');
    const hidden = await prisma.supportTicket.create({ data: { clubId: otherClubId, subject: 'Another club request', status: 'open' } });
    assert.equal((await supportCall('POST', { ticketId: hidden.id, body: 'Not mine' }, ownerToken)).status, 404, 'Another club\'s request looks like it does not exist');
    assert.equal((await supportCall('POST', { ticketId: randomUUID(), body: 'Nothing here' }, ownerToken)).status, 404);
    assert.equal((await supportCall('POST', { ticketId: mine.tickets[0].id, body: '<b>' }, ownerToken)).status, 400);
    assert.equal((await supportCall('POST', { ticketId: mine.tickets[0].id, body: 'Thanks, it works now.' }, ownerToken)).status, 200);
    assert.equal((await prisma.supportTicket.findUniqueOrThrow({ where: { id: mine.tickets[0].id } })).status, 'open', 'A reply reopens a resolved request');
    assert.equal(await prisma.supportMessage.count({ where: { ticketId: hidden.id } }), 0, 'Nothing was written to the other club');
    for (let i = 0; i < 4; i++) assert.equal((await supportCall('POST', { subject: 'Question number ' + i, body: 'Hello' }, ownerToken)).status, 200);
    assert.equal((await supportCall('POST', { subject: 'One too many', body: 'Hello' }, ownerToken)).status, 409, 'Open requests are capped');
    assert.ok((await (await call('/admin/support', { session: adminSession })).text()).includes('Question number 0'), 'The console sees the owner request');

    // Discount codes: an admin creates one, an owner applies it once, the next recorded payments use it up.
    const discountBody = { code: 'FIXT50', percentOff: 50, periods: 2, maxUses: 1 };
    assert.equal((await send('/api/admin/discounts', discountBody, 'POST', ownerSession)).status, 401);
    assert.equal((await send('/api/admin/discounts', { ...discountBody, percentOff: 0 }, 'POST')).status, 400);
    assert.equal((await send('/api/admin/discounts', { ...discountBody, percentOff: 100 }, 'POST')).status, 400, 'A 100% code is refused');
    assert.equal((await send('/api/admin/discounts', discountBody, 'POST')).status, 200);
    assert.equal((await send('/api/admin/discounts', discountBody, 'POST')).status, 409, 'A code cannot be created twice');
    const otherToken = JSON.parse(Buffer.from(cookie(otherOwner).replace(/^base64-/, ''), 'base64url').toString()).access_token as string;
    const redeem = (code: string, token?: string) => call('/api/pro/discount', { method: 'POST', body: JSON.stringify({ code }), headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) } });
    assert.equal((await redeem('FIXT50')).status, 401, 'Applying a code needs a sign-in');
    assert.equal((await redeem('NOPE123', otherToken)).status, 404);
    const applied = await redeem('fixt50', otherToken);
    assert.equal(applied.status, 200, output);
    assert.equal((await applied.json()).amountRs, 1250);
    const afterRedeem = await prisma.proSubscription.findUniqueOrThrow({ where: { ownerSupabaseId: otherOwner.id } });
    assert.deepEqual([afterRedeem.discountCode, afterRedeem.discountPercent, afterRedeem.discountPeriodsLeft], ['FIXT50', 50, 2]);
    assert.equal((await prisma.consoleDiscount.findUniqueOrThrow({ where: { code: 'FIXT50' } })).used, 1);
    assert.equal(await prisma.consoleDiscountRedemption.count({ where: { code: 'FIXT50', ownerSupabaseId: otherOwner.id } }), 1, 'The use is recorded against the owner');
    assert.match(await (await call('/admin/revenue?record=' + otherOwner.id, { session: adminSession })).text(), /amountRs\\?"\s*:\s*1250/, 'The Record payment dialog pre-fills the discounted amount');
    assert.equal((await redeem('FIXT50', otherToken)).status, 404, 'A used-up code reads as not valid');
    assert.equal((await send('/api/admin/discounts', { code: 'FIXT50', active: false }, 'PUT')).status, 200);
    assert.equal((await prisma.consoleDiscount.findUniqueOrThrow({ where: { code: 'FIXT50' } })).active, false);
    assert.equal((await send('/api/admin/discounts', { code: 'MISSING1', active: false }, 'PUT')).status, 404);
    assert.equal((await call('/api/admin/payments', { ...json({ ownerId: otherOwner.id, planKey: 'pro_monthly', method: 'cash', amountRs: 1250, receivedDay: clubDay(Date.now()) }), session: adminSession })).status, 200);
    assert.equal((await prisma.proSubscription.findUniqueOrThrow({ where: { ownerSupabaseId: otherOwner.id } })).discountPeriodsLeft, 1, 'A recorded payment uses up one covered payment');
    assert.ok((await (await call('/admin/plans', { session: adminSession })).text()).includes('FIXT50'), 'The Plans page lists the code');

    // Record payment: extends the period, writes the payment and the audit row, refuses a repeat.
    const payment = { ownerId: clubOwner.id, planKey: 'pro_monthly', method: 'jazzcash', amountRs: 2500, receivedDay: clubDay(Date.now()), reference: 'JC-TEST-1' };
    const paid = await call('/api/admin/payments', { ...json(payment), session: adminSession });
    assert.equal(paid.status, 200, output);
    const subscription = await prisma.proSubscription.findUniqueOrThrow({ where: { ownerSupabaseId: clubOwner.id } });
    assert.ok(subscription.currentPeriodEnd && subscription.currentPeriodEnd.getTime() >= oldEnd.getTime() + 27 * DAY, 'A paid month starts from the old period end');
    const row = await prisma.proPayment.findFirst({ where: { ownerSupabaseId: clubOwner.id } });
    assert.equal(row?.amountRs, 2500);
    assert.equal(row?.recordedBy, adminEmail);
    const paymentAudit = await prisma.auditLog.findFirst({ where: { action: 'RECORD_PAYMENT', actorEmail: adminEmail, createdAt: { gte: startedAt }, details: { contains: 'Rs 2,500' } } });
    assert.ok(paymentAudit?.details?.includes('Rs 2,500'), 'Recording a payment writes an audit row');
    assert.equal((await call('/api/admin/payments', { ...json(payment), session: adminSession })).status, 409, 'The same payment twice is refused');
    assert.equal(await prisma.proPayment.count({ where: { ownerSupabaseId: clubOwner.id } }), 1);
    assert.equal((await call('/api/admin/payments', { ...json({ ...payment, ownerId: randomUUID() }), session: adminSession })).status, 404);
    assert.equal((await call('/api/admin/payments', { ...json({ ...payment, amountRs: 0 }), session: adminSession })).status, 400);
    assert.equal((await call('/api/admin/payments', { ...json(payment), session: ownerSession })).status, 401);
    const revenue = await (await call('/admin/revenue', { session: adminSession })).text();
    assert.ok(revenue.includes('Crystal Cue Club') && revenue.includes('Rs 2,500'), 'The payment appears on the Revenue page');

    if (process.argv.includes('--screens')) {
      const out = resolve('design/evidence/pro/phase7');
      mkdirSync(out, { recursive: true });
      for (const [name, path] of [['overview', '/admin'], ['clubs', '/admin/clubs'], ['plans', '/admin/plans'], ['revenue', '/admin/revenue'], ['settings', '/admin/settings'], ['payments', '/admin/settings/payments'], ['areas', '/admin/areas'], ['map', '/admin/map'], ['health', '/admin/health'], ['growth', '/admin/growth'], ['support', '/admin/support?ticket=']]) {
        // Asynchronous on purpose: this process also hosts the fake Supabase auth server the page calls while rendering.
        const shot = spawn(process.execPath, ['design/tools/shot.mjs', 'page', origin + path, resolve(out, name + '-app.png')], {
          env: { ...process.env, CUE_SHOT_WIDTH: '1280', CUE_SHOT_HEIGHT: '800', CUE_SHOT_FIXTURE_COOKIE: JSON.stringify({ name: cookieName, value: adminSession }) },
          stdio: 'inherit', timeout: 80_000,
        });
        const [status] = await once(shot, 'exit');
        assert.equal(status, 0, 'Capture ' + name);
      }
    }
    console.log('Admin console checks passed: access, pages, CSV, plan editing with audit, switches, payment details, payments, duplicate guard.');
  } catch (error) {
    if (output) console.error(output);
    throw error;
  } finally {
    if (child && child.exitCode === null) {
      const stopped = once(child, 'exit').catch(() => undefined);
      child.kill();
      await Promise.race([stopped, delay(2500)]);
    }
    auth.close();
    // Fixtures first: subscriptions point at plan rows, so the plan table can only be changed back afterwards.
    await prisma.$transaction([
      prisma.proPayment.deleteMany({ where: { ownerSupabaseId: { in: ownerIds } } }),
      prisma.auditLog.deleteMany({ where: { actorEmail: adminEmail, createdAt: { gte: startedAt } } }),
      prisma.proSubscription.deleteMany({ where: { ownerSupabaseId: { in: ownerIds } } }),
      prisma.user.deleteMany({ where: { supabaseId: { in: ownerIds } } }),
      prisma.ownerShare.deleteMany({ where: { ownerSupabaseId: { in: ownerIds } } }),
      prisma.consoleDiscountRedemption.deleteMany({ where: { ownerSupabaseId: { in: ownerIds } } }),
      prisma.consoleDiscount.deleteMany({ where: { createdBy: adminEmail } }),
      prisma.supportTicket.deleteMany({ where: { clubId: { in: websiteIds } } }),
      prisma.consoleLead.deleteMany({ where: { createdBy: adminEmail } }),
      prisma.club.deleteMany({ where: { id: { in: websiteIds } } }),
      // Switches and payment details go back exactly as they were.
      prisma.platformSwitch.deleteMany(),
      prisma.platformSwitch.createMany({ data: originalSwitches }),
      prisma.paymentMethodSetting.deleteMany(),
      prisma.paymentMethodSetting.createMany({ data: originalMethods.map(row => ({ ...row, data: row.data as never })) }),
      prisma.consoleTerritory.deleteMany(),
      prisma.consoleTerritory.createMany({ data: originalTerritories }),
      prisma.clubLocation.deleteMany(),
      prisma.clubLocation.createMany({ data: originalLocations }),
      prisma.consoleAnnouncement.deleteMany({ where: { createdBy: adminEmail } }),
      prisma.consoleSetting.deleteMany(),
      prisma.consoleSetting.createMany({ data: originalConsoleSettings }),
    ]);
    // The plan table goes back exactly as it was, including who last changed each row.
    if (originalPlans.length) for (const { key, ...data } of originalPlans) await prisma.proPlan.update({ where: { key }, data });
    else await prisma.proPlan.deleteMany();
    await prisma.$disconnect();
  }
}

main().catch(error => { console.error(error instanceof Error ? error.message : error); process.exitCode = 1; });
