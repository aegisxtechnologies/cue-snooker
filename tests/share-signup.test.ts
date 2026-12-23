import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WRONG_CODE, setAuthConfigForTests, validateSignUp, verifySignUp, verifySignUpCode } from '../apps/mobile/src/club-signup';
import { shareAtSignUp, sharingOn } from '../apps/mobile/src/share-usage';
import { validateShare } from '../src/core/owner-share';

const memory = () => {
  const values = new Map<string, string>();
  return { getItem: (k: string) => values.get(k) ?? null, setItem: (k: string, v: string) => { values.set(k, v); }, removeItem: (k: string) => { values.delete(k); }, values };
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const club = { clubName: 'Crystal Cue Club', city: 'Karachi', data: { tables: [{}, {}], logs: [] } };
const details = { clubName: 'Crystal Cue Club', city: 'Karachi', fullName: 'Ali Raza', phone: '', email: 'ali@example.pk', password: 'long-enough-1' };

test('the Free sign-up needs a city; the staff and Pro form still does not', () => {
  assert.equal(validateSignUp({ ...details, city: '' }, { cityRequired: true }), 'Enter your city.');
  assert.equal(validateSignUp({ ...details, city: ' K ' }, { cityRequired: true }), 'Enter your city.');
  assert.equal(validateSignUp(details, { cityRequired: true }), null);
  assert.equal(validateSignUp({ ...details, city: '' }), null);
  assert.equal(validateSignUp({ ...details, clubName: '', city: '' }, { cityRequired: true }), 'Enter your club name.');
});

test('confirming the email code hands back the profile (with the city from sign-up) and the short-lived token', async () => {
  setAuthConfigForTests('https://auth.example.test', 'publishable-key-for-tests');
  const seen: string[] = [];
  const good = async (url: string | URL | Request) => {
    seen.push(String(url));
    return json({ access_token: 'token-from-code', user: { id: 'user-1', email: 'ali@example.pk', user_metadata: { clubName: 'Crystal Cue Club', city: 'Karachi' } } });
  };
  const result = await verifySignUp('Ali@Example.pk', '482 917', good as typeof fetch);
  assert.deepEqual(result, { profile: { userId: 'user-1', email: 'ali@example.pk', clubName: 'Crystal Cue Club', city: 'Karachi' }, token: 'token-from-code' });
  assert.deepEqual(await verifySignUpCode('ali@example.pk', '482917', good as typeof fetch), result.profile);
  assert.ok(seen.every(url => url === 'https://auth.example.test/auth/v1/verify'));
  const bad = async () => json({ error_code: 'otp_expired' }, 403);
  await assert.rejects(verifySignUp('ali@example.pk', '482917', bad as unknown as typeof fetch), e => (e as Error).message === WRONG_CODE);
  await assert.rejects(verifySignUp('ali@example.pk', '482', good as typeof fetch), /enter the code/i);
  const noToken = async () => json({ user: { id: 'user-1' } });
  await assert.rejects(verifySignUp('ali@example.pk', '482917', noToken as unknown as typeof fetch), e => (e as Error).message === WRONG_CODE);
});

test('the sign-up snapshot goes to the server with the token, carries only the agreed details, and passes the server check', async () => {
  const store = memory();
  const requests: { url: string; init: RequestInit }[] = [];
  const fetcher = async (url: string | URL | Request, init?: RequestInit) => { requests.push({ url: String(url), init: init ?? {} }); return json({ shared: true }); };
  assert.equal(sharingOn(store), false);
  const sent = await shareAtSignUp('token-from-code', club, '  Clifton  ', Date.UTC(2026, 11, 23), { base: 'https://cue.example.test/', fetcher: fetcher as typeof fetch, store });
  assert.equal(sent, true);
  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, 'https://cue.example.test/api/owner/share');
  assert.equal(requests[0].init.method, 'PUT');
  assert.equal((requests[0].init.headers as Record<string, string>).Authorization, 'Bearer token-from-code');
  const body = JSON.parse(String(requests[0].init.body));
  assert.deepEqual(Object.keys(body).sort(), ['appVersion', 'area', 'billsPerDay', 'city', 'clubName', 'share', 'tables']);
  assert.deepEqual(body, { share: true, clubName: 'Crystal Cue Club', city: 'Karachi', area: 'Clifton', appVersion: '', tables: 2, billsPerDay: 0 });
  assert.deepEqual(validateShare(body), body); // the server accepts exactly what the phone sends
  assert.equal(sharingOn(store), true);
});

test('a failed or impossible sign-up share never throws and is not remembered as on', async () => {
  const store = memory();
  const refused = async () => json({ error: 'No.' }, 500);
  const offline = async () => { throw new TypeError('fetch failed'); };
  assert.equal(await shareAtSignUp('t', club, '', Date.now(), { base: 'https://cue.example.test', fetcher: refused as unknown as typeof fetch, store }), false);
  assert.equal(await shareAtSignUp('t', club, '', Date.now(), { base: 'https://cue.example.test', fetcher: offline as unknown as typeof fetch, store }), false);
  let called = false;
  const spy = async () => { called = true; return json({}); };
  assert.equal(await shareAtSignUp('t', club, '', Date.now(), { base: '', fetcher: spy as unknown as typeof fetch, store }), false);
  assert.equal(called, false, 'a build with no server sends nothing');
  assert.equal(sharingOn(store), false);
  assert.equal(store.values.size, 0);
});
