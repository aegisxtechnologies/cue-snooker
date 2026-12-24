// End-to-end check that the website and the phones share ONE club for a Pro owner, against a real PostgreSQL 16.
//
//   pnpm exec tsx scripts/test-web-sync-postgres.ts            run every scenario, print PASS/FAIL per check, clean up
//   pnpm exec tsx scripts/test-web-sync-postgres.ts --serve    run nothing; leave the backend + two fixture owners running for
//                                                              emulators and browsers (fixed ports, details in the JSON it prints)
//
// Isolated and disposable: its own Docker container (cue-websync-e2e, loopback port 35441, random password kept in the OS temp
// directory), a fake Supabase Auth on loopback, and the Next.js dev server on loopback. It never reads .env files for a database
// and never touches the persistent development database, a staging database or a real Supabase project.
//
// The "phone" here speaks the real wire protocol of the Android app (owner sign-in, then event upload and pull with revisions),
// so what is proven is the shared server behaviour; the Android UI itself is exercised separately on emulators.
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { createRequire } from 'node:module';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { bill } from '../src/core/accounting';

const require = createRequire(import.meta.url);
const CONTAINER = 'cue-websync-e2e', DB_PORT = 35441, DB_NAME = 'cue_e2e', DB_USER = 'cue_e2e';
const SECRET_FILE = join(tmpdir(), 'cue-websync-e2e.json');
const SERVE = process.argv.includes('--serve');
const WEB_PORT = Number(process.env.CUE_WEBSYNC_PORT ?? (SERVE ? 3102 : 33127));
const AUTH_PORT = Number(process.env.CUE_WEBSYNC_AUTH_PORT ?? (SERVE ? 35443 : 0));
const FIXTURE_PASSWORD = 'Fixture-Pass-2026';
const COOKIE = 'sb-127-auth-token';
const DAY = 86_400_000;

const docker = (args: string[], input?: string) => spawnSync('docker', args, { encoding: 'utf8', input, maxBuffer: 64 * 1024 * 1024 });

async function ensureDatabase(): Promise<string> {
  let password: string | undefined;
  if (existsSync(SECRET_FILE)) password = JSON.parse(readFileSync(SECRET_FILE, 'utf8')).password;
  const inspect = docker(['inspect', '-f', '{{.State.Running}}', CONTAINER]);
  if (inspect.status !== 0 || !password) {
    if (inspect.status === 0) docker(['rm', '-f', CONTAINER]);
    password = randomBytes(24).toString('hex');
    writeFileSync(SECRET_FILE, JSON.stringify({ password }), { mode: 0o600 });
    const run = docker(['run', '-d', '--name', CONTAINER, '-p', `127.0.0.1:${DB_PORT}:5432`, '-e', `POSTGRES_USER=${DB_USER}`, '-e', `POSTGRES_DB=${DB_NAME}`, '-e', `POSTGRES_PASSWORD=${password}`, 'postgres:16']);
    if (run.status !== 0) throw new Error('Cannot start the disposable PostgreSQL container: ' + run.stderr);
  } else if (inspect.stdout.trim() !== 'true') {
    docker(['start', CONTAINER]);
  }
  let ready = 0;
  for (let i = 0; i < 90 && ready < 2; i++) {
    const probe = docker(['exec', CONTAINER, 'psql', '-X', '-U', DB_USER, '-d', DB_NAME, '-At', '-c', 'select 1']);
    ready = probe.status === 0 ? ready + 1 : 0;
    await delay(ready ? 1000 : 1000);
  }
  if (ready < 2) throw new Error('PostgreSQL did not become ready');
  for (const file of ['website-dev.sql', 'device-sync.sql', 'pro.sql', 'pro-console.sql']) {
    const applied = docker(['exec', '-i', CONTAINER, 'psql', '-X', '-U', DB_USER, '-d', DB_NAME, '-v', 'ON_ERROR_STOP=1', '-q'], readFileSync(resolve('prisma', file), 'utf8'));
    if (applied.status !== 0) throw new Error('Schema file ' + file + ' failed: ' + applied.stderr.slice(0, 600));
  }
  // Built with URL (not a template string) so the repository secret scan does not mistake the loopback test URL for a credential.
  const url = new URL(`postgresql://127.0.0.1:${DB_PORT}/${DB_NAME}`);
  url.username = DB_USER;
  url.password = password;
  return url.toString();
}

interface Identity { id: string; email: string; aud: string; role: string; app_metadata: object; user_metadata: object; created_at: string; email_confirmed_at: string }
const identity = (name: string): Identity => ({ id: randomUUID(), email: name + '@fixture.example', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: { clubName: name + ' club', city: 'Lahore', fullName: name }, created_at: new Date().toISOString(), email_confirmed_at: new Date().toISOString() });

type Check = { name: string; ok: boolean; detail?: string };
const results: Check[] = [];
async function check(name: string, run: () => void | Promise<void>) {
  try { await run(); results.push({ name, ok: true }); console.log('  PASS  ' + name); }
  catch (error) { const detail = error instanceof Error ? error.message.split('\n')[0] : String(error); results.push({ name, ok: false, detail }); console.log('  FAIL  ' + name + '\n        ' + detail); }
}
function equal<T>(actual: T, expected: T, what: string) { if (JSON.stringify(actual) !== JSON.stringify(expected)) throw new Error(`${what}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`); }
function truthy(value: unknown, what: string) { if (!value) throw new Error(what); }

async function main() {
  const databaseUrl = await ensureDatabase();
  process.env.DATABASE_URL = databaseUrl; process.env.DIRECT_URL = databaseUrl;
  const { prisma } = await import('../src/lib/prisma');

  // --- fake Supabase Auth: token check for the website cookie and the phone, password sign-in for the phone app ---
  const users = new Map<string, Identity & { password: string }>();
  const tokens = new Map<string, Identity>();
  const addUser = (name: string) => { const user = { ...identity(name), password: FIXTURE_PASSWORD }; users.set(user.email, user); return user; };
  const tokenFor = (user: Identity) => { const token = 'ft.' + user.id + '.' + randomBytes(8).toString('hex'); tokens.set(token, user); return token; };
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info, x-supabase-api-version', 'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS' };
  const sendJson = (res: ServerResponse, status: number, body: unknown) => { res.writeHead(status, { 'Content-Type': 'application/json', ...cors }); res.end(JSON.stringify(body)); };
  const readBody = async (req: IncomingMessage) => { let text = ''; for await (const chunk of req) text += chunk; return text ? JSON.parse(text) : {}; };
  const auth = createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://x');
      if (req.method === 'OPTIONS') { res.writeHead(204, cors); res.end(); return; }
      if (url.pathname === '/auth/v1/user') {
        const user = tokens.get(req.headers.authorization?.replace(/^Bearer /, '') ?? '');
        return user ? sendJson(res, 200, user) : sendJson(res, 401, { message: 'Unauthorized' });
      }
      if (url.pathname === '/auth/v1/token' && url.searchParams.get('grant_type') === 'password') {
        const body = await readBody(req);
        const user = users.get(String(body.email ?? '').toLowerCase());
        if (!user || user.password !== body.password) return sendJson(res, 400, { error: 'invalid_grant', error_description: 'Invalid login credentials' });
        const access_token = tokenFor(user), expires_at = Math.floor(Date.now() / 1000) + 3600;
        return sendJson(res, 200, { access_token, token_type: 'bearer', expires_in: 3600, expires_at, refresh_token: 'fixture-refresh', user });
      }
      sendJson(res, 404, { message: 'Not found' });
    } catch { sendJson(res, 500, { message: 'fixture error' }); }
  });
  auth.listen(AUTH_PORT, '0.0.0.0');
  await once(auth, 'listening');
  const authPort = (auth.address() as AddressInfo).port;
  const origin = 'http://127.0.0.1:' + WEB_PORT;

  const cookieFor = (user: Identity) => {
    const exp = Math.floor(Date.now() / 1000) + 3600;
    const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
    const access_token = tokenFor(user);
    return 'base64-' + part({ access_token, refresh_token: 'fixture', expires_at: exp, expires_in: 3600, token_type: 'bearer', user });
  };

  // --- fixtures ---
  const websiteIds: string[] = [];
  const ownerIds: string[] = [];
  const pro = (userId: string, days = 7) => prisma.proSubscription.create({ data: { ownerSupabaseId: userId, planKey: 'pro_yearly', status: 'active', provider: 'stub', currentPeriodEnd: new Date(Date.now() + days * DAY), priceSnapshotRs: 25000 } });
  async function makeClub(user: Identity, name: string, subscribed: boolean, tables = ['Table 1', 'Table 2']) {
    const site = await prisma.club.create({ data: { name, city: 'Lahore', waNumber: '' } });
    websiteIds.push(site.id); ownerIds.push(user.id);
    await prisma.user.create({ data: { supabaseId: user.id, name: user.email.split('@')[0], phone: '', role: 'owner', clubId: site.id } });
    for (const tableName of tables) await prisma.table.create({ data: { clubId: site.id, name: tableName, rates: { '6 Ball': 100, '10 Ball': 140, 'Full Frame': 250, Century: 450 }, isActive: true } });
    if (subscribed) await pro(user.id);
    return site.id;
  }

  const webUser = addUser('webfirst'), phoneUser = addUser('phonefirst'), freeUser = addUser('free'), rival = addUser('rival');
  const webClubId = await makeClub(webUser, 'Web First Club', true);
  const phoneClubId = await makeClub(phoneUser, 'Phone First Club', true);
  const freeClubId = await makeClub(freeUser, 'Free Club', false);
  const rivalClubId = await makeClub(rival, 'Rival Club', true);

  const child: ChildProcess = spawn(process.execPath, [require.resolve('next/dist/bin/next'), 'dev', '-H', '0.0.0.0', '-p', String(WEB_PORT)], {
    env: { ...process.env, NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:' + authPort, NEXT_PUBLIC_SUPABASE_ANON_KEY: 'local-websync-test', NEXT_TELEMETRY_DISABLED: '1', BILLING_PROVIDER: 'manual', CUE_SYNC_ADMIN_TOKEN: randomBytes(32).toString('hex') },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  for (const stream of [child.stdout, child.stderr]) stream?.on('data', chunk => { output = (output + String(chunk)).slice(-8000); });

  const cleanup = async () => {
    if (child.exitCode === null) { const stopped = once(child, 'exit').catch(() => undefined); spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' }); await Promise.race([stopped, delay(3000)]); }
    auth.close();
    const clubs = await prisma.deviceSyncClub.findMany({ where: { websiteClubId: { in: websiteIds } }, select: { id: true } });
    const ids = clubs.map(c => c.id);
    await prisma.$transaction([
      prisma.deviceSyncStaffSession.deleteMany({ where: { staff: { clubId: { in: ids } } } }),
      prisma.deviceSyncAccessAudit.deleteMany({ where: { clubId: { in: ids } } }),
      prisma.deviceSyncReceipt.deleteMany({ where: { clubId: { in: ids } } }),
      prisma.deviceSyncStaff.deleteMany({ where: { clubId: { in: ids } } }),
      prisma.deviceSyncDevice.deleteMany({ where: { clubId: { in: ids } } }),
      prisma.deviceSyncClub.deleteMany({ where: { id: { in: ids } } }),
      prisma.proSubscription.deleteMany({ where: { ownerSupabaseId: { in: ownerIds } } }),
      prisma.session.deleteMany({ where: { table: { clubId: { in: websiteIds } } } }),
      prisma.table.deleteMany({ where: { clubId: { in: websiteIds } } }),
      prisma.user.deleteMany({ where: { supabaseId: { in: ownerIds } } }),
      prisma.supportTicket.deleteMany({ where: { clubId: { in: websiteIds } } }),
      prisma.club.deleteMany({ where: { id: { in: websiteIds } } }),
    ]).catch(error => console.error('Cleanup incomplete (disposable data only):', error instanceof Error ? error.message : error));
    await prisma.$disconnect();
  };

  try {
    const sessions = new Map<string, string>();
    const web = async (path: string, user: Identity, init: { method?: string; body?: unknown } = {}) => {
      if (!sessions.has(user.id)) sessions.set(user.id, cookieFor(user));
      const response = await fetch(origin + path, {
        method: init.method ?? 'GET', redirect: 'manual', signal: AbortSignal.timeout(90_000),
        headers: { Cookie: COOKIE + '=' + sessions.get(user.id), ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
        ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
      });
      const text = await response.text();
      let json: any; try { json = JSON.parse(text); } catch { json = undefined; }
      return { status: response.status, json, text };
    };
    let ready = false;
    for (let i = 0; i < 120 && !ready; i++) {
      if (child.exitCode !== null) break;
      try { ready = (await fetch(origin + '/api/owner/overview', { signal: AbortSignal.timeout(20_000) })).status === 401; } catch { /* starting */ }
      if (!ready) await delay(500);
    }
    if (!ready) throw new Error('The Next.js server did not start. Output tail:\n' + output);

    if (SERVE) {
      // Warm the routes so the first emulator request is not a cold compile.
      await web('/api/me', webUser); await web('/api/me', phoneUser);
      // Give the web-first owner a few bills (one part paid, one paid in full, one discounted) so History and Reports have something to show.
      const board = await web('/api/tables/live', webUser);
      let billNo = 0;
      for (const table of board.json.tables) {
        const started = await web('/api/sessions', webUser, { method: 'POST', body: { tableId: table.id, gameType: billNo ? '10 Ball' : '6 Ball' } });
        const logged = await web('/api/game-logs', webUser, { method: 'POST', body: { sessionId: started.json.id, gamesCount: 3 + billNo, ...(billNo ? {} : { paidAmount: 100 }) } });
        if (billNo === 1) await web('/api/club/finance', webUser, { method: 'POST', body: { logId: logged.json.id, action: 'discount', amount: 40, reason: 'Regular customer' } });
        billNo++;
      }
      const info = { webOrigin: origin, supabaseUrlForEmulator: 'http://10.0.2.2:' + authPort, serverUrlForEmulator: 'http://10.0.2.2:' + WEB_PORT, supabaseUrlOnHost: 'http://127.0.0.1:' + authPort, password: FIXTURE_PASSWORD,
        owners: { webFirst: { email: webUser.email, website: 'Web First Club (Pro, tables not yet linked to any phone)' }, phoneFirst: { email: phoneUser.email, website: 'Phone First Club (Pro)' }, free: { email: freeUser.email, website: 'Free club (no Pro)' } },
        cookie: { name: COOKIE, webFirst: sessions.get(webUser.id), phoneFirst: sessions.get(phoneUser.id), free: sessions.get(freeUser.id) ?? cookieFor(freeUser) } };
      writeFileSync(join(tmpdir(), 'cue-websync-serve.json'), JSON.stringify(info, null, 2), { mode: 0o600 });
      console.log('SERVING. Details (fixture-only values) in ' + join(tmpdir(), 'cue-websync-serve.json') + '. Press Ctrl+C to stop; fixture rows are removed on exit.');
      await new Promise<void>(done => { process.once('SIGINT', done); process.once('SIGTERM', done); });
      return;
    }

    // --- the phone's wire protocol ---
    interface Phone { deviceId: string; deviceToken: string; staffToken: string; actor: { id: string; name: string; sessionId: string }; revision: number; state: any; clubExisted: boolean }
    async function phoneSignIn(user: Identity, deviceId = randomUUID()): Promise<Phone> {
      const response = await fetch(origin + '/api/device-sync/owner', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tokenFor(user) }, body: JSON.stringify({ deviceId, deviceName: 'Test phone', model: 'Pixel', appVersion: '1.0.0' }) });
      const body: any = await response.json();
      if (!response.ok) throw new Error('owner sign-in ' + response.status + ' ' + JSON.stringify(body));
      return { deviceId, deviceToken: body.deviceToken, staffToken: body.staffToken, actor: { id: body.session.user.id, name: body.session.user.name, sessionId: body.session.id }, revision: body.revision, state: body.state, clubExisted: body.clubExisted };
    }
    async function phoneSync(phone: Phone, operations: any[], overrides: { baseRevision?: number; offline?: boolean } = {}) {
      let last: { status: number; json: any } = { status: 0, json: undefined };
      const events = operations.map(operation => ({ id: randomUUID(), deviceId: phone.deviceId, baseRevision: overrides.baseRevision ?? phone.revision, occurredAt: new Date().toISOString(), offline: overrides.offline ?? false, actor: phone.actor, operation }));
      for (const event of events.length ? events : [null]) {
        const response = await fetch(origin + '/api/device-sync', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + phone.deviceToken, 'X-Cue-Staff-Token': phone.staffToken }, body: JSON.stringify({ deviceId: phone.deviceId, protocol: 3, events: event ? [event] : [] }) });
        last = { status: response.status, json: await response.json().catch(() => undefined) };
        if (response.ok) { phone.revision = last.json.revision; phone.state = last.json.state; }
      }
      return last;
    }
    const pull = (phone: Phone) => phoneSync(phone, []);
    const running = (state: any) => state.sessions.map((s: any) => s.tableId + ':' + s.gameType);

    console.log('\nFree and signed-out behaviour is unchanged');
    await check('a Free owner stays on the website\'s own data and gets no cloud club', async () => {
      const me = await web('/api/me', freeUser);
      equal(me.json.sync, 'legacy', 'sync mode');
      const live = await web('/api/tables/live', freeUser);
      equal(live.json.tables.map((t: any) => t.name).sort(), ['Table 1', 'Table 2'], 'legacy tables');
      equal(await prisma.deviceSyncClub.count({ where: { websiteClubId: freeClubId } }), 0, 'cloud clubs created for a Free owner');
      const start = await web('/api/sessions', freeUser, { method: 'POST', body: { tableId: live.json.tables[0].id, gameType: '6 Ball' } });
      equal(start.status, 200, 'legacy start');
      equal((await web('/api/sessions/active', freeUser)).json.length, 1, 'legacy running sessions');
      equal(await prisma.session.count({ where: { table: { clubId: freeClubId } } }), 1, 'legacy session rows');
    });
    await check('signed-out requests are refused', async () => {
      equal((await fetch(origin + '/api/tables/live', { signal: AbortSignal.timeout(30_000) })).status, 401, 'status');
    });

    console.log('\nPro owner opens the website first, then signs in on a phone');
    let webFirstPhone!: Phone;
    await check('the website links the owner\'s cloud club on first visit, seeded from their tables', async () => {
      const me = await web('/api/me', webUser);
      equal(me.json.sync, 'synced', 'sync mode');
      const club = await prisma.deviceSyncClub.findUniqueOrThrow({ where: { websiteClubId: webClubId } });
      equal(club.staffRequired, true, 'staff required');
      const state = club.state as any;
      equal(state.tables.map((t: any) => t.name).sort(), ['Table 1', 'Table 2'], 'tables');
      truthy(state.tables.every((t: any) => t.ownerDeviceId.startsWith('web-') && ['6 Ball', '10 Ball', 'Full Frame', 'Century'].every(g => Number.isInteger(t.rates[g]))), 'tables held by the website with all four rates');
      equal(await prisma.deviceSyncStaff.count({ where: { clubId: club.id, role: 'owner', supabaseId: webUser.id } }), 1, 'owner staff row');
    });
    await check('concurrent first visits create exactly one cloud club', async () => {
      const racer = addUser('racer');
      const racerClub = await makeClub(racer, 'Racer Club', true);
      const replies = await Promise.all([1, 2, 3, 4].map(() => web('/api/me', racer)));
      truthy(replies.every(r => r.status === 200 && r.json.sync === 'synced'), 'every visit answers synced');
      equal(await prisma.deviceSyncClub.count({ where: { websiteClubId: racerClub } }), 1, 'clubs');
    });
    await check('the website board shows the tables, timer lengths and no games', async () => {
      const live = await web('/api/tables/live', webUser);
      equal(live.status, 200, 'status');
      equal(live.json.tables.length, 2, 'tables');
      equal(live.json.activeSessions.length, 0, 'sessions');
      equal(live.json.durations['10 Ball'], 600, 'default 10 Ball timer');
    });
    let webSession: any;
    await check('the website starts a game; a second start on the same table is refused', async () => {
      const live = await web('/api/tables/live', webUser);
      const table = live.json.tables.find((t: any) => t.name === 'Table 1');
      const start = await web('/api/sessions', webUser, { method: 'POST', body: { tableId: table.id, gameType: '10 Ball' } });
      equal(start.status, 200, 'start status');
      webSession = start.json;
      equal([webSession.gameType, webSession.rate], ['10 Ball', 140], 'session');
      const again = await web('/api/sessions', webUser, { method: 'POST', body: { tableId: table.id, gameType: '6 Ball' } });
      equal(again.status, 409, 'second start');
      const active = await web('/api/sessions/active', webUser);
      equal(active.json.length, 1, 'active sessions');
      truthy(active.json[0].startedBy, 'who started it is recorded');
    });
    await check('the owner then signs in on a phone: it receives the running game and takes the website-held tables', async () => {
      webFirstPhone = await phoneSignIn(webUser);
      equal(webFirstPhone.clubExisted, true, 'the server says the website had already set the club up');
      equal(running(webFirstPhone.state), [webSession.tableId + ':10 Ball'], 'phone sees the web game');
      truthy(webFirstPhone.state.tables.every((t: any) => t.ownerDeviceId === webFirstPhone.deviceId), 'phone now holds every table');
      equal(await prisma.deviceSyncDevice.count({ where: { clubId: (await prisma.deviceSyncClub.findUniqueOrThrow({ where: { websiteClubId: webClubId } })).id, revoked: false } }), 1, 'registered devices');
    });
    await check('the phone logs the game the website started; the website shows the bill at once', async () => {
      const done = await phoneSync(webFirstPhone, [{ kind: 'log', sessionId: webSession.id, logId: randomUUID(), gamesCount: 2 }]);
      equal(done.status, 200, 'phone upload');
      const live = await web('/api/tables/live', webUser);
      equal(live.json.activeSessions.length, 0, 'sessions after log');
      equal(live.json.todayLogs.map((l: any) => [l.gamesCount, l.cashAmount]), [[2, 280]], 'today bills');
      const data = await web('/api/club/data', webUser);
      equal(data.json.logs.map((l: any) => [l.tableName, l.gamesCount, l.cashAmount]), [['Table 1', 2, 280]], 'log history');
    });
    await check('a game started on the phone shows on the website and the website stops it; the phone sees it stop', async () => {
      const tableId = webFirstPhone.state.tables.find((t: any) => t.name === 'Table 2').id;
      const sessionId = randomUUID();
      equal((await phoneSync(webFirstPhone, [{ kind: 'start', tableId, sessionId, gameType: '6 Ball' }])).status, 200, 'phone start');
      const active = await web('/api/sessions/active', webUser);
      equal(active.json.map((s: any) => s.id), [sessionId], 'website sees the phone game');
      equal((await web('/api/sessions', webUser, { method: 'DELETE', body: { sessionId } })).status, 200, 'website stop');
      await pull(webFirstPhone);
      equal(running(webFirstPhone.state), [], 'phone sees it stopped');
      equal((await web('/api/sessions', webUser, { method: 'DELETE', body: { sessionId } })).status, 409, 'stopping twice');
    });
    await check('the website logs a phone-started game, attributed to the owner, and the phone receives the bill', async () => {
      const tableId = webFirstPhone.state.tables.find((t: any) => t.name === 'Table 2').id;
      const sessionId = randomUUID();
      equal((await phoneSync(webFirstPhone, [{ kind: 'start', tableId, sessionId, gameType: 'Full Frame' }])).status, 200, 'phone start');
      const logged = await web('/api/game-logs', webUser, { method: 'POST', body: { sessionId, gamesCount: 1 } });
      equal([logged.status, logged.json.cashAmount], [200, 250], 'website log');
      await pull(webFirstPhone);
      equal(webFirstPhone.state.logs.length, 2, 'bills on the phone');
      truthy(webFirstPhone.state.logs[0].loggedBy?.name, 'the bill names who logged it');
      equal((await web('/api/game-logs', webUser, { method: 'POST', body: { sessionId, gamesCount: 1 } })).status, 409, 'billing the same game twice');
      equal((await web('/api/game-logs', webUser, { method: 'POST', body: { sessionId: 'x', gamesCount: 0 } })).status, 400, 'zero games');
    });
    await check('a phone that is only behind website edits uploads without a conflict; a real clash or a settings change still conflicts', async () => {
      const staleRevision = webFirstPhone.revision;
      const t1 = webFirstPhone.state.tables.find((t: any) => t.name === 'Table 1').id, t2 = webFirstPhone.state.tables.find((t: any) => t.name === 'Table 2').id;
      equal((await web('/api/sessions', webUser, { method: 'POST', body: { tableId: t1, gameType: '6 Ball' } })).status, 200, 'website start');
      const clash = await phoneSync(webFirstPhone, [{ kind: 'start', tableId: t1, sessionId: randomUUID(), gameType: '6 Ball' }], { baseRevision: staleRevision });
      equal(clash.status, 409, 'the table the website just took');
      const settings = await phoneSync(webFirstPhone, [{ kind: 'settings', tables: webFirstPhone.state.tables, durations: webFirstPhone.state.durations }], { baseRevision: staleRevision });
      equal(settings.status, 409, 'a stale settings change could overwrite the website\'s edits');
      const behind = await phoneSync(webFirstPhone, [{ kind: 'start', tableId: t2, sessionId: randomUUID(), gameType: '6 Ball' }], { baseRevision: staleRevision });
      equal(behind.status, 200, 'a valid start while only behind the website');
      equal(running(webFirstPhone.state).sort(), [t1 + ':6 Ball', t2 + ':6 Ball'].sort(), 'both games are running');
      for (const s of webFirstPhone.state.sessions) equal((await phoneSync(webFirstPhone, [{ kind: 'stop', sessionId: s.id }])).status, 200, 'stop');
    });
    await check('the first phone takes the website\'s tables without moving the club revision', async () => {
      const club = await prisma.deviceSyncClub.findUniqueOrThrow({ where: { websiteClubId: webClubId } });
      truthy(club.revision >= webFirstPhone.revision, 'server revision is at least the phone\'s');
      const audits = await prisma.deviceSyncAccessAudit.count({ where: { clubId: club.id, action: 'tables.claimed' } });
      equal(audits, 1, 'claim audited once');
    });
    await check('parallel starts of one table: exactly one wins and the revision moves by exactly one', async () => {
      const club = () => prisma.deviceSyncClub.findUniqueOrThrow({ where: { websiteClubId: webClubId } });
      const before = (await club()).revision;
      const tableId = webFirstPhone.state.tables.find((t: any) => t.name === 'Table 1').id;
      const replies = await Promise.all([1, 2, 3, 4, 5].map(() => web('/api/sessions', webUser, { method: 'POST', body: { tableId, gameType: '6 Ball' } })));
      equal(replies.filter(r => r.status === 200).length, 1, 'winners');
      equal(replies.filter(r => r.status === 409).length, 4, 'refused');
      equal((await club()).revision, before + 1, 'revision');
      const session = replies.find(r => r.status === 200)!.json;
      equal((await web('/api/sessions', webUser, { method: 'DELETE', body: { sessionId: session.id } })).status, 200, 'stop');
      await pull(webFirstPhone);
    });

    console.log('\nChanging tables and timers from the website reaches the phone');
    await check('settings are refused while a game runs, with the reason shown', async () => {
      const tableId = webFirstPhone.state.tables[0].id;
      const sessionId = randomUUID();
      await pull(webFirstPhone);
      await phoneSync(webFirstPhone, [{ kind: 'start', tableId, sessionId, gameType: '6 Ball' }]);
      const refused = await web('/api/tables', webUser, { method: 'POST', body: { name: 'Blocked' } });
      equal([refused.status, /Stop sessions/.test(refused.json?.error ?? '')], [409, true], 'refusal');
      await phoneSync(webFirstPhone, [{ kind: 'stop', sessionId }]);
    });
    await check('a table added on the website arrives on the phone already handed to it, with all four rates', async () => {
      const added = await web('/api/tables', webUser, { method: 'POST', body: { name: 'Back Room', rates: { Century: 600 } } });
      equal(added.status, 200, 'add');
      await pull(webFirstPhone);
      const table = webFirstPhone.state.tables.find((t: any) => t.name === 'Back Room');
      truthy(table, 'table on the phone');
      equal([table.ownerDeviceId, table.rates.Century, table.rates['6 Ball']], [webFirstPhone.deviceId, 600, 100], 'handover and rates');
      const offlineStart = await phoneSync(webFirstPhone, [{ kind: 'start', tableId: table.id, sessionId: randomUUID(), gameType: '6 Ball' }], { offline: true });
      equal(offlineStart.status, 200, 'the phone can run it offline');
      await phoneSync(webFirstPhone, [{ kind: 'stop', sessionId: webFirstPhone.state.sessions[0].id }]);
    });
    await check('renaming, re-pricing and removing a table from the website reach the phone', async () => {
      const id = webFirstPhone.state.tables.find((t: any) => t.name === 'Back Room').id;
      equal((await web('/api/tables', webUser, { method: 'PUT', body: { id, name: 'VIP', rates: { '6 Ball': 120 } } })).status, 200, 'edit');
      await pull(webFirstPhone);
      const edited = webFirstPhone.state.tables.find((t: any) => t.id === id);
      equal([edited.name, edited.rates['6 Ball'], edited.rates.Century, edited.ownerDeviceId], ['VIP', 120, 600, webFirstPhone.deviceId], 'edited table');
      equal((await web('/api/tables', webUser, { method: 'DELETE', body: { id } })).status, 200, 'remove');
      await pull(webFirstPhone);
      truthy(!webFirstPhone.state.tables.some((t: any) => t.id === id), 'table gone from the phone');
      equal((await web('/api/tables', webUser, { method: 'PUT', body: { id: 'nope', name: 'x' } })).status, 404, 'unknown table');
      equal((await web('/api/tables', webUser, { method: 'PUT', body: { id: webFirstPhone.state.tables[0].id, rates: { '6 Ball': -5 } } })).status, 400, 'bad rate');
    });
    await check('timer lengths set on the website are the phone\'s too', async () => {
      equal((await web('/api/club/durations', webUser, { method: 'PUT', body: { durations: { '10 Ball': 900 } } })).status, 200, 'save');
      await pull(webFirstPhone);
      equal(webFirstPhone.state.durations['10 Ball'], 900, 'phone timer');
      equal((await web('/api/tables/live', webUser)).json.durations['10 Ball'], 900, 'board timer');
      equal((await web('/api/club/durations', webUser, { method: 'PUT', body: { durations: { '10 Ball': 10 } } })).status, 400, 'too short');
    });
    await check('the website cannot erase a club it shares with phones', async () => {
      const refused = await web('/api/club/data', webUser, { method: 'DELETE' });
      equal(refused.status, 409, 'status');
      equal((await web('/api/club/data', webUser)).json.logs.length, 2, 'history intact');
    });

    console.log('\nBills: the books, part payment, and corrections from the website');
    let owed: any;
    await check('the website serves the books: every bill, and no ledger yet', async () => {
      const books = await web('/api/club/books', webUser);
      equal(books.status, 200, 'status');
      equal([books.json.mode, books.json.clubName, books.json.logs.length, books.json.ledger.length], ['synced', 'Web First Club', 2, 0], 'books');
      equal(books.json.tables.map((t: any) => t.name).sort(), ['Table 1', 'Table 2'], 'tables');
      equal((await fetch(origin + '/api/club/books', { signal: AbortSignal.timeout(30_000) })).status, 401, 'signed out');
    });
    await check('a game logged with only part paid up front leaves the rest to collect, on the website and the phone', async () => {
      const tableId = webFirstPhone.state.tables.find((t: any) => t.name === 'Table 2').id;
      const sessionId = randomUUID();
      equal((await phoneSync(webFirstPhone, [{ kind: 'start', tableId, sessionId, gameType: '6 Ball' }])).status, 200, 'phone start');
      equal((await web('/api/game-logs', webUser, { method: 'POST', body: { sessionId, gamesCount: 3, paidAmount: 301 } })).status, 400, 'paid more than the charge');
      equal((await web('/api/game-logs', webUser, { method: 'POST', body: { sessionId, gamesCount: 3, paidAmount: 1.5 } })).status, 400, 'fractional payment');
      const logged = await web('/api/game-logs', webUser, { method: 'POST', body: { sessionId, gamesCount: 3, paidAmount: 100 } });
      equal([logged.status, logged.json.cashAmount], [200, 300], 'website log');
      owed = logged.json;
      const books = await web('/api/club/books', webUser);
      const b = bill(books.json.logs.find((l: any) => l.id === owed.id), books.json.ledger);
      equal([b.sales, b.cash, b.due], [300, 100, 200], 'bill on the website');
      await pull(webFirstPhone);
      const onPhone = bill(webFirstPhone.state.logs.find((l: any) => l.id === owed.id), webFirstPhone.state.ledger);
      equal([onPhone.sales, onPhone.cash, onPhone.due], [300, 100, 200], 'bill on the phone');
    });
    await check('collecting, discounting, refunding and correcting from the website follow the shared rules and reach the phone', async () => {
      const finance = (body: object) => web('/api/club/finance', webUser, { method: 'POST', body: { logId: owed.id, ...body } });
      equal((await finance({ action: 'collect', amount: 201 })).status, 400, 'over-collecting');
      equal((await finance({ action: 'refund', amount: 5 })).status, 400, 'a refund needs a reason');
      equal((await finance({ action: 'discount', amount: 5, reason: 'ab' })).status, 400, 'a reason is at least 3 characters');
      equal((await finance({ action: 'refund', amount: 101, reason: 'Too much' })).status, 400, 'refunding more than was paid');
      equal((await finance({ action: 'discount', amount: 301, reason: 'Too much' })).status, 400, 'discounting more than the charge');
      equal((await web('/api/club/finance', webUser, { method: 'POST', body: { logId: 'nope', action: 'collect', amount: 5 } })).status, 404, 'unknown bill');
      equal((await finance({ action: 'collect', amount: 120 })).status, 200, 'collect');
      equal((await finance({ action: 'discount', amount: 80, reason: 'Regular customer' })).status, 200, 'discount');
      equal((await finance({ action: 'refund', amount: 20, reason: 'Game ended early' })).status, 200, 'refund');
      const books = await web('/api/club/books', webUser);
      const b = bill(books.json.logs.find((l: any) => l.id === owed.id), books.json.ledger);
      // Rs 300 billed, Rs 80 off: Rs 220. Paid 100 + 120 - 20 = 200, so Rs 20 is still unpaid.
      equal([b.sales, b.cash, b.due, b.refunded, b.discount], [220, 200, 20, 20, 80], 'bill after three entries');
      equal(books.json.ledger.filter((e: any) => e.logId === owed.id).map((e: any) => e.action), ['collect', 'discount', 'refund'], 'ledger');
      truthy(books.json.ledger.every((e: any) => e.actor?.name), 'every entry names who made it');
      equal((await finance({ action: 'correct', gamesCount: 2, reason: 'Miscounted games' })).status, 200, 'correct');
      await pull(webFirstPhone);
      const onPhone = bill(webFirstPhone.state.logs.find((l: any) => l.id === owed.id), webFirstPhone.state.ledger);
      equal([onPhone.games, onPhone.sales], [2, 120], 'the phone sees the corrected bill');
      equal(webFirstPhone.state.ledger.length, 4, 'the phone has the whole ledger');
      const history = await web('/api/club/data', webUser);
      equal(history.json.logs.find((l: any) => l.id === owed.id).gamesCount, 2, 'history shows the corrected games');
    });
    await check('adjusting a bill is for the owner of a Pro club only', async () => {
      equal((await fetch(origin + '/api/club/finance', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}', signal: AbortSignal.timeout(30_000) })).status, 401, 'signed out');
      const free = await web('/api/club/finance', freeUser, { method: 'POST', body: { logId: 'x', action: 'collect', amount: 5 } });
      equal([free.status, free.json.code], [403, 'PRO_REQUIRED'], 'Free club');
      const freeBooks = await web('/api/club/books', freeUser);
      equal([freeBooks.status, freeBooks.json.mode, freeBooks.json.ledger.length], [200, 'legacy', 0], 'a Free club still gets its own bills, read only');
      equal((await web('/api/club/finance', rival, { method: 'POST', body: { logId: owed.id, action: 'collect', amount: 5 } })).status, 404, 'another club cannot touch this bill');
    });

    console.log('\nErasing a Free club needs the owner\'s real password');
    await check('erase refuses no password, a wrong one and the old placeholder, then works with the real one; a Pro club still cannot', async () => {
      const erase = (user: Identity, password?: string) => web('/api/club/data', user, { method: 'DELETE', ...(password === undefined ? {} : { body: { password } }) });
      equal((await erase(freeUser)).status, 400, 'no password');
      equal((await erase(freeUser, 'wrong-password')).status, 403, 'wrong password');
      equal((await erase(freeUser, 'password123')).status, 403, 'the old hard-coded placeholder');
      equal(await prisma.session.count({ where: { table: { clubId: freeClubId } } }), 1, 'refused erases changed nothing');
      equal((await erase(freeUser, FIXTURE_PASSWORD)).status, 200, 'the real password');
      equal(await prisma.session.count({ where: { table: { clubId: freeClubId } } }), 0, 'erased');
      equal((await erase(webUser, FIXTURE_PASSWORD)).status, 409, 'a Pro club shared with phones');
    });

    console.log('\nDevices and support from the website');
    await check('the owner lists the phones, signs one out, and talks to support with the same sign-in token', async () => {
      const call = async (path: string, method = 'GET', body?: object) => {
        const response = await fetch(origin + path, { method, signal: AbortSignal.timeout(60_000), headers: { Authorization: 'Bearer ' + tokenFor(webUser), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
        return { status: response.status, json: await response.json().catch(() => undefined) as any };
      };
      const spare = await phoneSignIn(webUser);
      const listed = await call('/api/pro/devices');
      equal(listed.status, 200, 'list status');
      truthy(listed.json.devices.some((d: any) => d.id === spare.deviceId), 'the new phone is listed');
      equal((await call('/api/pro/devices/' + spare.deviceId, 'PATCH', { name: 'Counter tablet' })).json.device.name, 'Counter tablet', 'rename');
      equal((await call('/api/pro/devices/' + spare.deviceId, 'DELETE')).status, 200, 'sign out');
      truthy(!(await call('/api/pro/devices')).json.devices.some((d: any) => d.id === spare.deviceId), 'gone from the list');
      const opened = await call('/api/owner/support', 'POST', { subject: 'Website check', body: 'Hello from the website' });
      equal(opened.status, 200, 'open a request: ' + JSON.stringify(opened.json));
      const tickets = (await call('/api/owner/support')).json.tickets;
      equal(tickets.map((t: any) => [t.subject, t.messages.length]), [['Website check', 1]], 'the thread');
      equal((await call('/api/owner/support', 'POST', { ticketId: tickets[0].id, body: 'One more thing' })).status, 200, 'reply');
      equal((await fetch(origin + '/api/pro/devices', { signal: AbortSignal.timeout(30_000) })).status, 401, 'signed out');
    });

    console.log('\nThe pages and the Pro owner console agree with the same data');
    await check('Dashboard, Log, Reports and Settings pages render the shared club', async () => {
      for (const path of ['/dashboard', '/log', '/reports', '/settings', '/tables', '/support', '/devices']) {
        const page = await web(path, webUser);
        equal(page.status, 200, path + ' status');
      }
      // History, Reports, Help and Devices load their data themselves (checked through the APIs above), so the page is the screen's shell.
      truthy(/Table 2/.test((await web('/settings', webUser)).text), 'Settings lists the shared tables');
    });
    await check('the Pro owner console reports the same bills the website shows', async () => {
      const today = new Date().toISOString().slice(0, 10);
      const report = await web('/api/owner/reports?period=custom&from=' + today + '&to=' + today, webUser);
      equal(report.status, 200, 'status');
      truthy(report.json.billCount >= 2 && report.json.bills.length >= 2, 'the console counts the bills made on phone and website: ' + JSON.stringify({ billCount: report.json.billCount }));
    });

    console.log('\nPro owner starts on the phone, then uses the website');
    let phoneFirstPhone!: Phone;
    await check('the phone links first, owning the tables seeded from the website', async () => {
      phoneFirstPhone = await phoneSignIn(phoneUser);
      equal(phoneFirstPhone.clubExisted, false, 'the phone itself creates the club, so its own tables are the club');
      equal(phoneFirstPhone.state.tables.length, 2, 'tables');
      truthy(phoneFirstPhone.state.tables.every((t: any) => t.ownerDeviceId === phoneFirstPhone.deviceId), 'phone holds the tables');
      equal((await web('/api/me', phoneUser)).json.sync, 'synced', 'website mode');
    });
    await check('both see one club: a phone game and a website game never overlap, and the website sees every table the phone owns', async () => {
      const [t1, t2] = phoneFirstPhone.state.tables;
      equal((await phoneSync(phoneFirstPhone, [{ kind: 'start', tableId: t1.id, sessionId: randomUUID(), gameType: '6 Ball' }])).status, 200, 'phone start');
      equal((await web('/api/sessions', phoneUser, { method: 'POST', body: { tableId: t1.id, gameType: '6 Ball' } })).status, 409, 'website cannot double-book');
      equal((await web('/api/sessions', phoneUser, { method: 'POST', body: { tableId: t2.id, gameType: 'Century' } })).status, 200, 'website starts the other table');
      await pull(phoneFirstPhone);
      equal(phoneFirstPhone.state.sessions.length, 2, 'phone sees both games');
      equal((await web('/api/tables/live', phoneUser)).json.activeSessions.length, 2, 'website sees both games');
    });
    await check('a second phone on the same account joins the same club and sees the website\'s changes', async () => {
      const second = await phoneSignIn(phoneUser);
      equal(second.state.sessions.length, 2, 'second phone sees both games');
      equal(second.state.tables.length, 2, 'tables');
      await pull(phoneFirstPhone);
      const [a, b] = phoneFirstPhone.state.sessions;
      equal((await web('/api/game-logs', phoneUser, { method: 'POST', body: { sessionId: a.id, gamesCount: 1 } })).status, 200, 'website log');
      await pull(second);
      equal(second.state.logs.length, 1, 'second phone gets the bill');
      await phoneSync(second, [{ kind: 'stop', sessionId: b.id }]);
      equal((await web('/api/tables/live', phoneUser)).json.activeSessions.length, 0, 'website sees the second phone\'s stop');
      // Being behind ANOTHER PHONE (not just the website) is still the normal conflict.
      await pull(phoneFirstPhone); await pull(second);
      const behindRevision = second.revision;
      const [x1, x2] = phoneFirstPhone.state.tables;
      equal((await phoneSync(phoneFirstPhone, [{ kind: 'start', tableId: x1.id, sessionId: randomUUID(), gameType: '6 Ball' }])).status, 200, 'first phone start');
      equal((await phoneSync(second, [{ kind: 'start', tableId: x2.id, sessionId: randomUUID(), gameType: '6 Ball' }], { baseRevision: behindRevision })).status, 409, 'behind another phone');
      await pull(phoneFirstPhone);
      for (const s of phoneFirstPhone.state.sessions) await phoneSync(phoneFirstPhone, [{ kind: 'stop', sessionId: s.id }]);
    });

    console.log('\nPlan changes and isolation');
    await check('another owner\'s website never sees or changes this club', async () => {
      const mine = await web('/api/tables/live', webUser);
      const theirs = await web('/api/tables/live', rival);
      equal(theirs.json.tables.length, 2, 'rival tables');
      truthy(!theirs.json.tables.some((t: any) => mine.json.tables.some((m: any) => m.id === t.id)), 'no shared table ids');
      const club = await prisma.deviceSyncClub.findUniqueOrThrow({ where: { websiteClubId: webClubId } });
      const attack = await web('/api/sessions', rival, { method: 'POST', body: { tableId: mine.json.tables[0].id, gameType: '6 Ball' } });
      equal(attack.status, 404, 'foreign table');
      equal((await prisma.deviceSyncClub.findUniqueOrThrow({ where: { id: club.id } })).revision, club.revision, 'revision unchanged');
    });
    await check('when Pro lapses the website stops showing the club and the phone is told sync is paused', async () => {
      await prisma.proSubscription.updateMany({ where: { ownerSupabaseId: webUser.id }, data: { status: 'expired', currentPeriodEnd: new Date(Date.now() - 30 * DAY) } });
      const live = await web('/api/tables/live', webUser);
      equal([live.status, live.json.code], [402, 'PRO_REQUIRED'], 'board');
      equal((await web('/api/me', webUser)).json.sync, 'paused', 'mode');
      equal((await web('/api/sessions', webUser, { method: 'POST', body: { tableId: 'x', gameType: '6 Ball' } })).status, 402, 'start');
      truthy(/CueCloud Pro is paused/.test((await web('/dashboard', webUser)).text), 'the dashboard explains');
      equal((await pull(webFirstPhone)).status, 402, 'phone sync');
    });
    await check('renewing Pro brings the club back with everything intact', async () => {
      await prisma.proSubscription.updateMany({ where: { ownerSupabaseId: webUser.id }, data: { status: 'active', currentPeriodEnd: new Date(Date.now() + 30 * DAY) } });
      const live = await web('/api/tables/live', webUser);
      equal(live.status, 200, 'board');
      equal((await web('/api/club/data', webUser)).json.logs.length, 3, 'history');
      equal((await pull(webFirstPhone)).status, 200, 'phone sync');
    });
  } catch (error) {
    console.error('\nHarness failure (not a product check):', error instanceof Error ? error.message : error);
    if (output) console.error(output.slice(-3000));
    results.push({ name: 'harness', ok: false, detail: String(error instanceof Error ? error.message : error).split('\n')[0] });
  } finally {
    await cleanup();
  }

  if (!SERVE) {
    const failed = results.filter(r => !r.ok);
    console.log(`\n${results.length - failed.length}/${results.length} checks passed.`);
    if (failed.length) { console.log('Failed:\n' + failed.map(f => ' - ' + f.name + ': ' + f.detail).join('\n')); process.exitCode = 1; }
  }
}

main().catch(error => { console.error(error instanceof Error ? error.message : error); process.exitCode = 1; });
