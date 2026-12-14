import assert from 'node:assert/strict';
import test from 'node:test';
import { StubProvider } from '../src/core/billing';
import { ProError } from '../src/core/entitlements';
import { createClub, InMemoryClubStore, listClubs, updateClub, type ClubDeps } from '../src/core/pro-clubs';
import { InMemoryProStore, subscribe } from '../src/core/pro-service';

const T0 = Date.parse('2026-12-14T10:00:00Z'), DAY = 86_400_000;
function setup() {
  const now = { t: T0 };
  const d: ClubDeps = { store: new InMemoryProStore(), provider: new StubProvider(), now: () => now.t, clubs: new InMemoryClubStore() };
  return { d, now };
}
const refused = (promise: Promise<unknown>, status: number, code: string) =>
  assert.rejects(promise, (e: unknown) => e instanceof ProError && e.status === status && e.code === code);

test('a Free owner is refused on every clubs route (402 PRO_REQUIRED)', async () => {
  const { d } = setup();
  await refused(listClubs(d, 'free'), 402, 'PRO_REQUIRED');
  await refused(createClub(d, 'free', { name: 'Second Club' }), 402, 'PRO_REQUIRED');
  await refused(updateClub(d, 'free', 'club-1234', { name: 'Renamed' }), 402, 'PRO_REQUIRED');
});

test('a paused owner is refused after Pro ends, and nothing was deleted', async () => {
  const { d, now } = setup();
  await subscribe(d, 'o1', { planKey: 'pro_monthly' });
  await createClub(d, 'o1', { id: 'club-first-1', name: 'Crystal Cue Club' });
  now.t = T0 + 15 * DAY;
  await refused(listClubs(d, 'o1'), 402, 'PRO_REQUIRED');
  assert.equal((await d.clubs.list('o1')).length, 1, 'the club row is kept');
});

test('the plan limit is enforced on the server: club N+1 is refused with LIMIT_REACHED', async () => {
  const { d } = setup();
  await subscribe(d, 'o1', { planKey: 'pro_monthly' });
  const limit = (await d.store.plans()).find(p => p.key === 'pro_monthly')!.maxClubs;
  for (let n = 1; n <= limit; n++) await createClub(d, 'o1', { name: 'Club ' + n });
  await refused(createClub(d, 'o1', { name: 'One too many' }), 402, 'LIMIT_REACHED');
  assert.equal((await listClubs(d, 'o1')).length, limit);
});

test('registering the same club id twice is harmless and does not count twice', async () => {
  const { d } = setup();
  await subscribe(d, 'o1', { planKey: 'pro_monthly' });
  const a = await createClub(d, 'o1', { id: 'club-same-01', name: 'Crystal Cue Club', city: 'Karachi' });
  const b = await createClub(d, 'o1', { id: 'club-same-01', name: 'Crystal Cue Club', city: 'Karachi' });
  assert.deepEqual(a, b);
  assert.equal((await listClubs(d, 'o1')).length, 1);
});

test('one owner cannot take or edit another owner’s club', async () => {
  const { d } = setup();
  await subscribe(d, 'o1', { planKey: 'pro_monthly' });
  await subscribe(d, 'o2', { planKey: 'pro_monthly' });
  await createClub(d, 'o1', { id: 'club-owned-1', name: 'Crystal Cue Club' });
  await refused(createClub(d, 'o2', { id: 'club-owned-1', name: 'Stolen' }), 409, 'CLUB_TAKEN');
  await refused(updateClub(d, 'o2', 'club-owned-1', { name: 'Stolen' }), 404, 'NOT_FOUND');
  assert.deepEqual(await listClubs(d, 'o2'), []);
  assert.equal((await listClubs(d, 'o1'))[0].name, 'Crystal Cue Club');
});

test('archiving hides a club but keeps it; the last visible club cannot be archived; restoring respects the limit', async () => {
  const { d } = setup();
  await subscribe(d, 'o1', { planKey: 'pro_monthly' });
  const limit = (await d.store.plans()).find(p => p.key === 'pro_monthly')!.maxClubs;
  const first = await createClub(d, 'o1', { name: 'First' });
  await refused(updateClub(d, 'o1', first.id, { archived: true }), 409, 'LAST_CLUB');
  const second = await createClub(d, 'o1', { name: 'Second' });
  const archived = await updateClub(d, 'o1', second.id, { archived: true });
  assert.equal(archived.archived, true);
  assert.equal((await listClubs(d, 'o1')).length, 2, 'still listed, never deleted');
  // An archived club does not use a slot, so the owner can fill the plan with others…
  for (let n = 0; n < limit - 1; n++) await createClub(d, 'o1', { name: 'Filler ' + n });
  // …and then cannot restore it past the limit.
  await refused(updateClub(d, 'o1', second.id, { archived: false }), 402, 'LIMIT_REACHED');
});

test('names are validated and trimmed; rename keeps the rest', async () => {
  const { d } = setup();
  await subscribe(d, 'o1', { planKey: 'pro_monthly' });
  await refused(createClub(d, 'o1', { name: ' ' }), 400, 'INVALID_NAME');
  await refused(createClub(d, 'o1', { name: 'x'.repeat(81) }), 400, 'INVALID_NAME');
  await refused(createClub(d, 'o1', { id: 'a b', name: 'Fine Club' }), 400, 'INVALID_ID');
  const club = await createClub(d, 'o1', { name: '  Break Point Club ', city: ' Lahore ', address: 'Mall Road' });
  assert.equal(club.name, 'Break Point Club'); assert.equal(club.city, 'Lahore');
  const renamed = await updateClub(d, 'o1', club.id, { name: 'Break Point' });
  assert.equal(renamed.name, 'Break Point'); assert.equal(renamed.address, 'Mall Road');
});
