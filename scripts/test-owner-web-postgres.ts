import assert from 'node:assert/strict';
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import type { AddressInfo } from 'node:net';
import { resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { clubDay, dayStart } from '../src/core/accounting';
import { emptyState } from '../src/core/club-sync';
import { prisma } from '../src/lib/prisma';

const DAY = 86_400_000;
const require = createRequire(import.meta.url);
const cookieName = 'sb-127-auth-token';

async function main() {
  const db = new URL(process.env.DATABASE_URL ?? '');
  assert.ok(['localhost', '127.0.0.1'].includes(db.hostname) && ['35439', '55439'].includes(db.port) && db.pathname === '/cue_sync_dev',
    'Use the isolated localhost development database');

  const identity = (name: string, confirmed = true) => ({ id: randomUUID(), email: name + '@fixture.example', aud: 'authenticated',
    role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString(),
    email_confirmed_at: confirmed ? new Date().toISOString() : undefined });
  const owner = identity('owner'), other = identity('other'), free = identity('free'), unconfirmed = identity('unconfirmed', false);
  const localUsers = new Map<string, ReturnType<typeof identity>>();
  const cookie = (user: ReturnType<typeof identity>) => {
    const exp = Math.floor(Date.now() / 1000) + 3600;
    const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
    const access_token = part({ alg: 'HS256', typ: 'JWT' }) + '.' + part({ sub: user.id, exp, aud: 'authenticated' }) + '.fixture';
    localUsers.set(access_token, user);
    return 'base64-' + part({ access_token, refresh_token: 'development-fixture', expires_at: exp, expires_in: 3600, token_type: 'bearer', user });
  };
  const sessions = [cookie(owner), cookie(other), cookie(free), cookie(unconfirmed)];
  const auth = createServer((request, response) => {
    const user = localUsers.get(request.headers.authorization?.replace(/^Bearer /, '') ?? '');
    const allowed = request.url === '/auth/v1/user' && user;
    response.writeHead(allowed ? 200 : 401, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify(allowed ? user : { message: 'Unauthorized' }));
  });
  auth.listen(0, '127.0.0.1');
  await once(auth, 'listening');
  const authPort = (auth.address() as AddressInfo).port;
  const webPort = Number(process.env.CUE_OWNER_TEST_PORT ?? 33126);
  const origin = 'http://127.0.0.1:' + webPort;
  let child: ChildProcess | undefined;
  const websiteIds: string[] = [], registryIds: string[] = [], clubIds: string[] = [];
  let output = '';
  try {
    const today = clubDay(Date.now()), start = dayStart(today) - 6 * DAY;
    const period = new URLSearchParams({ period: 'custom', from: clubDay(start), to: today });
    const createWebsite = async (userId: string, name: string) => {
      const site = await prisma.club.create({ data: { name, city: 'Karachi', waNumber: '' } });
      websiteIds.push(site.id);
      await prisma.user.create({ data: { supabaseId: userId, name: 'Fixture Owner', phone: '', role: 'owner', clubId: site.id } });
      await prisma.proSubscription.create({ data: { ownerSupabaseId: userId, planKey: 'pro_yearly', status: 'active',
        provider: 'stub', currentPeriodEnd: new Date(Date.now() + 7 * DAY), priceSnapshotRs: 25000 } });
      return site.id;
    };
    const mainClub = await createWebsite(owner.id, 'Crystal Cue Club');
    const otherClub = await createWebsite(other.id, 'Hidden Other Owner Club');
    const extra = await prisma.proClub.create({ data: { id: randomUUID(), name: 'Break Point Club', ownerSupabaseId: owner.id, city: 'Lahore' } });
    registryIds.push(extra.id);
    const archived = await prisma.proClub.create({ data: { id: randomUUID(), name: 'Hidden Archived Club', ownerSupabaseId: owner.id, archivedAt: new Date() } });
    registryIds.push(archived.id);
    async function projection(link: { websiteClubId?: string; proClubId?: string }, name: string, multiplier: number) {
      const state = emptyState();
      const deviceId = randomUUID();
      const rates = { '6 Ball': 120, '10 Ball': 450, 'Full Frame': 750, Century: 900 };
      state.tables = ['Table 1', 'Table 2', 'Table 3', 'Table 4'].map((label, i) => ({ id: 'fixture-table-' + i, name: label, ownerDeviceId: deviceId, rates }));
      for (let day = 0; day <= 6; day++) {
        for (let entry = 0; entry < 2 + day % 3; entry++) {
          const id = randomUUID(), table = state.tables[entry], cashAmount = (entry + 1) * (day + 2) * 200 * multiplier;
          const timestamp = Math.min(Date.now() - 2_000, start + day * DAY + (12 + entry) * 3600_000);
          state.logs.push({ id, sessionId: randomUUID(), tableId: table.id, tableName: table.name, gameType: '10 Ball',
            loggedBy: { id: 'fixture-staff', name: entry % 2 ? 'Hamza Ali' : 'Bilal Khan' }, gamesCount: 2, cashAmount, rate: cashAmount / 2,
            initialPaid: entry === 2 ? Math.round(cashAmount / 2) : cashAmount, timestamp: new Date(timestamp).toISOString() });
        }
      }
      const club = await prisma.deviceSyncClub.create({ data: { ...link, name, staffRequired: true, state: JSON.parse(JSON.stringify(state)) } });
      clubIds.push(club.id);
      await prisma.deviceSyncDevice.create({ data: { id: deviceId, clubId: club.id, name: 'Counter tablet', tokenHash: randomUUID(), lastSeen: new Date() } });
      return club.id;
    }
    const selected = await projection({ websiteClubId: mainClub }, 'Crystal Cue Club', 2);
    await projection({ proClubId: extra.id }, 'Break Point Club', 1);
    const hidden = await projection({ websiteClubId: otherClub }, 'Hidden Other Owner Club', 4);
    await projection({ proClubId: archived.id }, 'Hidden Archived Club', 3);

    child = spawn(process.execPath, [require.resolve('next/dist/bin/next'), 'dev', '-H', '127.0.0.1', '-p', String(webPort)], {
      env: { ...process.env, NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:' + authPort, NEXT_PUBLIC_SUPABASE_ANON_KEY: 'local-owner-test',
        NEXT_TELEMETRY_DISABLED: '1', BILLING_PROVIDER: 'manual' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    for (const stream of [child.stdout, child.stderr]) stream?.on('data', chunk => { output = (output + String(chunk)).slice(-6000); });
    const app = (path: string, session?: string) => fetch(origin + path, {
      redirect: 'manual', ...(session ? { headers: { Cookie: cookieName + '=' + session } } : {}), signal: AbortSignal.timeout(60_000),
    });
    let ready = false;
    for (let i = 0; i < 60 && !ready; i++) {
      if (child.exitCode !== null) break;
      try { ready = (await app('/api/owner/overview')).status === 401; } catch { /* server is starting */ }
      if (!ready) await delay(500);
    }
    assert.ok(ready, 'The Next.js fixture server must start');

    const redirect = await app('/overview');
    assert.equal(redirect.status, 307);
    assert.match(redirect.headers.get('location') ?? '', /\/login\?next=\/overview/);
    assert.equal((await app('/api/owner/reports', sessions[2])).status, 402);
    assert.equal((await app('/api/owner/reports', sessions[3])).status, 403);
    assert.equal((await app('/api/owner/reports?club=' + hidden, sessions[0])).status, 404);
    const otherReport = await (await app('/api/owner/overview?' + period, sessions[1])).json();
    assert.deepEqual(otherReport.clubs.map((row: { id: string }) => row.id), [hidden]);
    const browserReport = await app('/api/owner/reports?' + period, sessions[0]);
    assert.equal(browserReport.status, 200);
    assert.match(browserReport.headers.get('cache-control') ?? '', /no-store/);
    const report = await browserReport.json();
    assert.equal(report.clubs.length, 2);
    assert.equal(report.bills.length, 25);
    assert.ok(report.billCount > 25 && report.sales > report.cash);
    const csv = await app('/api/owner/reports.csv?' + period + '&club=' + selected, sessions[0]);
    assert.equal(csv.status, 200);
    assert.match(csv.headers.get('content-disposition') ?? '', /attachment/);
    const content = await csv.text();
    assert.match(content, /Crystal Cue Club/);
    assert.doesNotMatch(content, /Hidden Other Owner Club|Break Point Club/);
    for (const [path, heading] of [
      ['/overview?' + period, 'Overview'], ['/overview/reports?' + period, 'Reports'], ['/overview/clubs', 'Clubs'],
      ['/overview/staff', 'Staff'], ['/overview/devices', 'Devices'], ['/overview/billing', 'Billing'],
    ]) {
      const response = await app(path, sessions[0]);
      assert.equal(response.status, 200, path);
      const html = await response.text();
      assert.match(html, new RegExp('<h1>' + heading + '</h1>'), path);
      assert.doesNotMatch(html, /Hidden Other Owner Club|Hidden Archived Club/);
    }

    if (process.argv.includes('--screens')) {
      const out = resolve('design/evidence/pro/phase6');
      mkdirSync(out, { recursive: true });
      for (const [page, path] of [['overview', '/overview?'], ['reports', '/overview/reports?']]) {
        // Asynchronous on purpose: this process also hosts the fake Supabase auth server the page calls while rendering.
        const screenshot = spawn(process.execPath, ['design/tools/shot.mjs', 'page', origin + path + period, resolve(out, page + '-app.png')], {
          env: { ...process.env, CUE_SHOT_WIDTH: '1280', CUE_SHOT_HEIGHT: '800', CUE_SHOT_FIXTURE_COOKIE: JSON.stringify({ name: cookieName, value: sessions[0] }) },
          stdio: 'inherit', timeout: 80_000,
        });
        const [status] = await once(screenshot, 'exit');
        assert.equal(status, 0, 'Capture ' + page);
      }
    }
    console.log('Owner web checks passed: cookie authentication, plan gates, club isolation, filters, pagination, CSV, and workspace pages.');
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
    await prisma.$transaction([
      prisma.deviceSyncDevice.deleteMany({ where: { clubId: { in: clubIds } } }),
      prisma.deviceSyncClub.deleteMany({ where: { id: { in: clubIds } } }),
      prisma.proClub.deleteMany({ where: { id: { in: registryIds } } }),
      prisma.proSubscription.deleteMany({ where: { ownerSupabaseId: { in: [owner.id, other.id] } } }),
      prisma.user.deleteMany({ where: { supabaseId: { in: [owner.id, other.id] } } }),
      prisma.club.deleteMany({ where: { id: { in: websiteIds } } }),
    ]);
    await prisma.$disconnect();
  }
}

main().catch(error => { console.error(error instanceof Error ? error.message : error); process.exitCode = 1; });
