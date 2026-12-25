// Live check of website <-> phone sync against a REAL deployment and its real Supabase Auth.
//
//   STAGING_EMAIL=... STAGING_PASSWORD=... pnpm exec tsx scripts/check-staging-web-sync.ts [origin]
//
// Use a throwaway Pro owner only. It writes test games into that one club and stops them again. The Supabase address and public key
// are read from the deployed site's own JavaScript (they are public by design); credentials come from the environment and are never printed.
// The "phone" speaks the Android app's wire protocol (owner sign-in with the Supabase token, then event upload and pull).
import { randomUUID } from 'node:crypto';

const ORIGIN = (process.argv[2] ?? 'https://cue-cloud-staging.vercel.app').replace(/\/$/, '');
const EMAIL = process.env.STAGING_EMAIL, PASSWORD = process.env.STAGING_PASSWORD;
if (!EMAIL || !PASSWORD) { console.error('Set STAGING_EMAIL and STAGING_PASSWORD.'); process.exit(2); }
const TEST_TABLE = 'ZZ Sync Test';

let passed = 0, failed = 0;
const equal = (actual: unknown, expected: unknown, what: string) => { if (JSON.stringify(actual) !== JSON.stringify(expected)) throw new Error(`${what}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`); };
const truthy = (value: unknown, what: string) => { if (!value) throw new Error(what); };
async function check(name: string, run: () => Promise<void>) {
  try { await run(); passed++; console.log('PASS  ' + name); } catch (error) { failed++; console.log('FAIL  ' + name + '\n        ' + (error instanceof Error ? error.message : String(error))); }
}
const get = async (url: string, init: RequestInit = {}) => fetch(url, { ...init, signal: AbortSignal.timeout(90_000) });

async function discoverSupabase() {
  const html = await (await get(ORIGIN + '/login')).text();
  // Page chunks of the App Router are named inside the page payload (with escaped slashes), not only in script tags.
  const scripts = [...new Set([...html.replace(/\\\//g, '/').matchAll(/static\/chunks\/[^"'\s\\]+?\.js/g)].map(m => '/_next/' + m[0]))];
  let url: string | undefined, key: string | undefined;
  for (const path of scripts) {
    const text = await (await get(ORIGIN + path)).text();
    url ??= text.match(/https:\/\/[a-z0-9]{15,25}\.supabase\.co/)?.[0];
    for (const candidate of text.match(/eyJ[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{15,}|sb_publishable_[A-Za-z0-9_-]{20,}/g) ?? []) {
      if (candidate.startsWith('sb_publishable_')) { key ??= candidate; continue; }
      try { if (JSON.parse(Buffer.from(candidate.split('.')[1], 'base64url').toString()).role === 'anon') key ??= candidate; } catch { /* not a JWT */ }
    }
    if (url && key) break;
  }
  if (!url || !key) throw new Error('Could not find the public Supabase settings in the deployed site');
  return { url, key };
}

interface Session { access_token: string; refresh_token: string; expires_at: number; expires_in: number; token_type: string; user: unknown }
async function main() {
  const { url, key } = await discoverSupabase();
  const ref = new URL(url).hostname.split('.')[0];
  console.log('Supabase project ref: ' + ref + '   site: ' + ORIGIN + '\n');
  let session!: Session;
  let cookie = '';
  const cookieFor = (s: Session) => {
    const value = 'base64-' + Buffer.from(JSON.stringify(s)).toString('base64url');
    const name = 'sb-' + ref + '-auth-token';
    if (value.length <= 3180) return `${name}=${value}`;
    const parts: string[] = [];
    for (let i = 0; i * 3180 < value.length; i++) parts.push(`${name}.${i}=${value.slice(i * 3180, (i + 1) * 3180)}`);
    return parts.join('; ');
  };
  const signIn = async () => {
    const response = await get(url + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { apikey: key, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: EMAIL, password: PASSWORD }) });
    const body: any = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error('Supabase sign-in refused: ' + response.status + ' ' + (body.error_description ?? body.msg ?? body.error ?? ''));
    session = body; cookie = cookieFor(session);
  };
  const web = async (path: string, init: { method?: string; body?: unknown } = {}) => {
    const response = await get(ORIGIN + path, { method: init.method ?? 'GET', redirect: 'manual',
      headers: { Cookie: cookie, Origin: ORIGIN, ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
      ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}) });
    const text = await response.text();
    let json: any; try { json = JSON.parse(text); } catch { json = undefined; }
    return { status: response.status, json, text };
  };

  interface Phone { deviceId: string; deviceToken: string; staffToken: string; actor: { id: string; name: string; sessionId: string }; revision: number; state: any; clubExisted: boolean }
  async function phoneSignIn(): Promise<Phone> {
    const deviceId = randomUUID();
    const response = await get(ORIGIN + '/api/device-sync/owner', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + session.access_token }, body: JSON.stringify({ deviceId, deviceName: 'Sync check phone', model: 'Check', appVersion: '1.0.0' }) });
    const body: any = await response.json();
    if (!response.ok) throw new Error('owner sign-in ' + response.status + ' ' + JSON.stringify(body));
    return { deviceId, deviceToken: body.deviceToken, staffToken: body.staffToken, actor: { id: body.session.user.id, name: body.session.user.name, sessionId: body.session.id }, revision: body.revision, state: body.state, clubExisted: body.clubExisted };
  }
  async function phoneSync(phone: Phone, operations: any[], overrides: { baseRevision?: number; offline?: boolean } = {}) {
    let last: { status: number; json: any } = { status: 0, json: undefined };
    const events = operations.map(operation => ({ id: randomUUID(), deviceId: phone.deviceId, baseRevision: overrides.baseRevision ?? phone.revision, occurredAt: new Date().toISOString(), offline: overrides.offline ?? false, actor: phone.actor, operation }));
    for (const event of events.length ? events : [null]) {
      const response = await get(ORIGIN + '/api/device-sync', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + phone.deviceToken, 'X-Cue-Staff-Token': phone.staffToken }, body: JSON.stringify({ deviceId: phone.deviceId, protocol: 3, events: event ? [event] : [] }) });
      last = { status: response.status, json: await response.json().catch(() => undefined) };
      if (response.ok) { phone.revision = last.json.revision; phone.state = last.json.state; }
    }
    return last;
  }
  const pull = (phone: Phone) => phoneSync(phone, []);
  const running = (state: any) => state.sessions.map((s: any) => s.tableId + ':' + s.gameType).sort();

  let phone!: Phone;
  const stopEverything = async () => {
    const active = await web('/api/sessions/active');
    for (const s of Array.isArray(active.json) ? active.json : []) await web('/api/sessions', { method: 'DELETE', body: { sessionId: s.id } });
  };

  // Every run registers one fake phone, and a plan only allows a few devices, so earlier runs' phones are signed out first (only ones named like this check's).
  const signOutCheckPhones = async () => {
    const headers = { Authorization: 'Bearer ' + session.access_token };
    const listed: any = await (await get(ORIGIN + '/api/pro/devices', { headers })).json().catch(() => ({}));
    for (const device of Array.isArray(listed.devices) ? listed.devices : []) {
      if (device.name === 'Sync check phone') await get(ORIGIN + '/api/pro/devices/' + encodeURIComponent(device.id), { method: 'DELETE', headers });
    }
  };

  console.log('Sign-in and mode');
  await check('Supabase accepts the owner email and password', async () => { await signIn(); truthy(session.access_token, 'no access token'); });
  if (!session) { console.log('\nCannot continue without a session.'); process.exit(1); }
  await signOutCheckPhones();
  await check('signed-out requests to the website API are refused', async () => { equal((await get(ORIGIN + '/api/tables/live')).status, 401, 'status'); });
  let mode = '';
  await check('the website runs this owner in synced mode (Pro is active)', async () => {
    const me = await web('/api/me');
    equal(me.status, 200, 'status ' + me.text.slice(0, 120));
    mode = me.json.sync;
    equal(me.json.sync, 'synced', 'sync mode (legacy = no Pro plan recorded, paused = Pro lapsed)');
  });
  if (mode !== 'synced') { console.log(`\nStopped: the owner is in "${mode}" mode, so the shared club cannot be tested.`); process.exit(1); }

  console.log('\nWebsite first, then a phone');
  let tableA: any, tableB: any;
  await check('the board shows the owner\'s tables, timers and no running games', async () => {
    await stopEverything();
    const live = await web('/api/tables/live');
    equal(live.status, 200, 'status');
    equal(live.json.activeSessions.length, 0, 'running games');
    truthy(live.json.tables.length >= 1, 'at least one table');
    [tableA, tableB] = live.json.tables;
    truthy(live.json.durations && live.json.durations['10 Ball'] > 0, 'timer lengths');
  });
  let webGame: any;
  await check('the website starts a game; starting the same table again is refused', async () => {
    const start = await web('/api/sessions', { method: 'POST', body: { tableId: tableA.id, gameType: '10 Ball' } });
    equal(start.status, 200, 'start ' + start.text.slice(0, 120));
    webGame = start.json;
    equal((await web('/api/sessions', { method: 'POST', body: { tableId: tableA.id, gameType: '6 Ball' } })).status, 409, 'second start');
  });
  await check('a phone signs in with the same account, sees the running game and holds the tables', async () => {
    phone = await phoneSignIn();
    equal(phone.clubExisted, true, 'club already set up by the website');
    equal(running(phone.state), [tableA.id + ':10 Ball'], 'games on the phone');
    // Only the FIRST phone takes over the website-held tables. On a re-run an earlier check phone is already registered and keeps them,
    // so the lasting rule is that no table is left held by the website.
    truthy(phone.state.tables.every((t: any) => !String(t.ownerDeviceId).startsWith('web-')), 'a table is still held by the website');
  });
  await check('the phone bills the website-started game; the website shows that bill', async () => {
    equal((await phoneSync(phone, [{ kind: 'log', sessionId: webGame.id, logId: randomUUID(), gamesCount: 2 }])).status, 200, 'phone log');
    const live = await web('/api/tables/live');
    equal(live.json.activeSessions.length, 0, 'running games after bill');
    equal(live.json.todayLogs.map((l: any) => [l.tableId ?? l.tableName, l.gamesCount, l.cashAmount]).length >= 1, true, 'bill present');
    const last = live.json.todayLogs[0];
    equal([last.gamesCount, last.cashAmount], [2, 2 * webGame.rate], 'bill amount');
  });
  await check('a game started on the phone shows on the website; the website stops it; the phone sees it stop', async () => {
    const sessionId = randomUUID();
    equal((await phoneSync(phone, [{ kind: 'start', tableId: tableA.id, sessionId, gameType: '6 Ball' }])).status, 200, 'phone start');
    equal((await web('/api/sessions/active')).json.map((s: any) => s.id), [sessionId], 'website sees it');
    equal((await web('/api/sessions', { method: 'DELETE', body: { sessionId } })).status, 200, 'website stop');
    await pull(phone);
    equal(running(phone.state), [], 'phone sees it stopped');
  });
  await check('the website bills a phone-started game and the phone receives the bill', async () => {
    const sessionId = randomUUID();
    const before = phone.state.logs.length;
    equal((await phoneSync(phone, [{ kind: 'start', tableId: tableA.id, sessionId, gameType: 'Full Frame' }])).status, 200, 'phone start');
    const logged = await web('/api/game-logs', { method: 'POST', body: { sessionId, gamesCount: 1 } });
    equal(logged.status, 200, 'website log ' + logged.text.slice(0, 120));
    await pull(phone);
    equal(phone.state.logs.length, before + 1, 'bills on the phone');
    equal((await web('/api/game-logs', { method: 'POST', body: { sessionId, gamesCount: 1 } })).status, 409, 'billing twice');
  });
  await check('a phone only behind website edits uploads without a conflict; a real clash still conflicts', async () => {
    if (!tableB) return;
    const stale = phone.revision;
    equal((await web('/api/sessions', { method: 'POST', body: { tableId: tableA.id, gameType: '6 Ball' } })).status, 200, 'website start');
    equal((await phoneSync(phone, [{ kind: 'start', tableId: tableA.id, sessionId: randomUUID(), gameType: '6 Ball' }], { baseRevision: stale })).status, 409, 'clash');
    equal((await phoneSync(phone, [{ kind: 'start', tableId: tableB.id, sessionId: randomUUID(), gameType: '6 Ball' }], { baseRevision: stale })).status, 200, 'valid start while behind');
    await stopEverything(); await pull(phone);
    equal(running(phone.state), [], 'all stopped');
  });

  console.log('\nTables, rates and timers');
  await check('settings changes are refused while a game runs, with a reason', async () => {
    const sessionId = randomUUID();
    equal((await phoneSync(phone, [{ kind: 'start', tableId: tableA.id, sessionId, gameType: '6 Ball' }])).status, 200, 'phone start');
    const refused = await web('/api/tables', { method: 'POST', body: { name: TEST_TABLE } });
    equal([refused.status, /Stop sessions/.test(refused.json?.error ?? '')], [409, true], 'refusal');
    await stopEverything(); await pull(phone);
  });
  let addedId = '';
  await check('a table added on the website reaches the phone, handed to it', async () => {
    const added = await web('/api/tables', { method: 'POST', body: { name: TEST_TABLE, rates: { Century: 600 } } });
    equal(added.status, 200, 'add ' + added.text.slice(0, 120));
    await pull(phone);
    const table = phone.state.tables.find((t: any) => t.name === TEST_TABLE);
    truthy(table, 'table on the phone');
    addedId = table.id;
    equal([table.ownerDeviceId, table.rates.Century], [phone.deviceId, 600], 'handover and rate');
  });
  await check('renaming and re-pricing a table on the website reach the phone', async () => {
    equal((await web('/api/tables', { method: 'PUT', body: { id: addedId, name: TEST_TABLE + ' 2', rates: { '6 Ball': 123 } } })).status, 200, 'edit');
    await pull(phone);
    const t = phone.state.tables.find((x: any) => x.id === addedId);
    equal([t.name, t.rates['6 Ball']], [TEST_TABLE + ' 2', 123], 'edited');
  });
  await check('timer length set on the website is the phone\'s too, then restored', async () => {
    const original = (await web('/api/tables/live')).json.durations['10 Ball'];
    equal((await web('/api/club/durations', { method: 'PUT', body: { durations: { '10 Ball': 905 } } })).status, 200, 'save');
    await pull(phone);
    equal(phone.state.durations['10 Ball'], 905, 'phone timer');
    equal((await web('/api/club/durations', { method: 'PUT', body: { durations: { '10 Ball': original } } })).status, 200, 'restore');
  });
  await check('removing the test table from the website removes it from the phone', async () => {
    equal((await web('/api/tables', { method: 'DELETE', body: { id: addedId } })).status, 200, 'remove');
    await pull(phone);
    truthy(!phone.state.tables.some((t: any) => t.id === addedId), 'gone from the phone');
  });
  await check('the website refuses to erase a club it shares with phones', async () => { equal((await web('/api/club/data', { method: 'DELETE' })).status, 409, 'status'); });

  console.log('\nBad values and support');
  await check('the server refuses bad rates, names and timer lengths and leaves the club as it was', async () => {
    const before = (await web('/api/tables/live')).json;
    const was = before.tables.find((t: any) => t.id === tableA.id);
    for (const [what, body] of [['negative rate', { rates: { '6 Ball': -5 } }], ['fractional rate', { rates: { '6 Ball': 1.5 } }], ['text rate', { rates: { '6 Ball': 'ten' } }], ['61-character name', { name: 'x'.repeat(61) }], ['empty name', { name: '   ' }]] as Array<[string, any]>) {
      const refused = await web('/api/tables', { method: 'PUT', body: { id: tableA.id, name: was.name, ...body } });
      truthy(refused.status >= 400 && refused.status < 500, `${what} was not refused (status ${refused.status})`);
    }
    for (const [what, value] of [['5 seconds', 5], ['a billion seconds', 1_000_000_000], ['negative', -60]] as Array<[string, number]>) {
      const refused = await web('/api/club/durations', { method: 'PUT', body: { durations: { '10 Ball': value } } });
      truthy(refused.status >= 400 && refused.status < 500, `timer of ${what} was not refused (status ${refused.status})`);
    }
    const after = (await web('/api/tables/live')).json;
    equal([after.tables.find((t: any) => t.id === tableA.id), after.durations], [was, before.durations], 'club changed after refused edits');
  });
  const bearer = (path: string, body?: unknown) => get(ORIGIN + path, { method: body === undefined ? 'GET' : 'POST', headers: { Authorization: 'Bearer ' + session.access_token, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }).then(async r => ({ status: r.status, json: await r.json().catch(() => undefined) as any }));
  await check('an owner can send a support request, see it listed and reply in it (keeps at most one test request open)', async () => {
    // An owner may only have a few requests open, so the check reuses its own earlier request instead of opening a new one every run.
    const SUBJECT = '[automated check] ignore';
    const before = await bearer('/api/owner/support');
    equal(before.status, 200, 'list ' + JSON.stringify(before.json));
    let id: string | undefined = before.json.tickets.find((t: any) => t.subject === SUBJECT && t.status !== 'resolved')?.id;
    if (!id) {
      const opened = await bearer('/api/owner/support', { subject: SUBJECT, body: 'Automated staging check. Nothing to do; this can be marked resolved.' });
      equal(opened.status, 200, 'open ' + JSON.stringify(opened.json));
      id = opened.json.id as string;
    }
    const count = before.json.tickets.find((t: any) => t.id === id)?.messages.length ?? 1;
    const reply = await bearer('/api/owner/support', { ticketId: id, body: 'Automated reply.' });
    equal(reply.status, 200, 'reply ' + JSON.stringify(reply.json));
    const ticket = (await bearer('/api/owner/support')).json.tickets.find((t: any) => t.id === id);
    truthy(ticket, 'request not listed');
    equal([ticket.messages.length, ticket.messages[ticket.messages.length - 1].author], [count + 1, 'owner'], 'the reply is on the request');
    equal((await bearer('/api/owner/support', { subject: '', body: '' })).status >= 400, true, 'empty request accepted');
  });

  console.log('\nPages and the owner console');
  await check('Tables, Dashboard, Log, Reports and Settings pages render for the shared club', async () => {
    for (const path of ['/tables', '/dashboard', '/log', '/reports', '/settings']) equal((await web(path)).status, 200, path);
  });
  await check('the books route returns the shared club to its owner', async () => {
    const books = await web('/api/club/books');
    equal(books.status, 200, 'status ' + books.text.slice(0, 100));
    equal(books.json.mode, 'synced', 'mode');
    truthy(Array.isArray(books.json.tables) && Array.isArray(books.json.logs) && Array.isArray(books.json.ledger), 'books shape');
  });
  await check('the deployed pages carry the latest fixes (read from the live JavaScript)', async () => {
    const wanted: Array<[string, string, string]> = [
      ['/dashboard', 'Net sales (Rs)', 'dashboard'], ['/dashboard', 'no sales last period', 'dashboard'],
      ['/tables', 'Pick a game type to start the timer', 'start popup'], ['/settings', 'Danger zone', 'settings'], ['/settings', 'Enter your owner password to confirm', 'erase confirmation'],
    ];
    const chunksOf = async (path: string) => {
      const html = (await web(path)).text.replace(/\\\//g, '/');
      return [...new Set([...html.matchAll(/static\/chunks\/[^"'\s\\]+?\.js/g)].map(m => '/_next/' + m[0]))];
    };
    const cache = new Map<string, string>();
    for (const [path, text, label] of wanted) {
      let found = false;
      for (const chunk of await chunksOf(path)) {
        if (!cache.has(chunk)) cache.set(chunk, await (await get(ORIGIN + chunk)).text());
        if (cache.get(chunk)!.includes(text)) { found = true; break; }
      }
      truthy(found, `"${text}" (${label}) is not in the deployed ${path} code yet`);
    }
  });
  await check('the owner console reports the bills made on the phone and the website', async () => {
    // The club's day runs on Pakistan time (UTC+5), which is ahead of UTC for part of every evening.
    const today = new Date(Date.now() + 5 * 3_600_000).toISOString().slice(0, 10);
    const report = await web('/api/owner/reports?period=custom&from=' + today + '&to=' + today);
    equal(report.status, 200, 'status ' + report.text.slice(0, 100));
    truthy(report.json.billCount >= 2, 'bill count ' + report.json.billCount);
  });

  await stopEverything();
  await signOutCheckPhones();
  console.log(`\n${passed} passed, ${failed} failed (against ${ORIGIN})`);
  process.exit(failed ? 1 : 0);
}
main().catch(error => { console.error('Check aborted: ' + (error instanceof Error ? error.message : String(error))); process.exit(1); });
