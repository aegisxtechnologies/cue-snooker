import assert from 'node:assert/strict';
import test from 'node:test';
import { StubProvider } from '../src/core/billing';
import { DEFAULT_PLANS, entitlementFor, ProError, type SubscriptionRecord } from '../src/core/entitlements';
import {
  activeDevices, assertDeviceSlot, cleanDeviceName, cleanLabel, InMemoryDeviceStore, listDevices, ONLINE_WINDOW_MS, renameDevice, signOutDevice,
  type DeviceDeps, type ProDeviceRecord,
} from '../src/core/pro-devices';
import { InMemoryProStore } from '../src/core/pro-service';

const T0 = Date.parse('2027-01-17T10:00:00Z'), DAY = 86_400_000;
const sub = (ownerId: string, over: Partial<SubscriptionRecord> = {}): SubscriptionRecord => ({
  ownerId, planKey: 'pro_monthly', status: 'active', trialEndsAt: null, currentPeriodEnd: new Date(T0 + 10 * DAY).toISOString(),
  provider: 'stub', providerLabel: null, providerRef: null, priceSnapshotRs: 2500, discountCode: null, activeClubId: null,
  cancelledAt: null, trialUsed: true, createdAt: new Date(T0 - 30 * DAY).toISOString(), ...over,
});
const device = (id: string, over: Partial<ProDeviceRecord> = {}): ProDeviceRecord => ({
  id, clubId: 'club-1', name: id, model: 'Model', appVersion: '1.4.0', createdAt: new Date(T0 - DAY).toISOString(),
  lastSeenAt: new Date(T0 - 30_000).toISOString(), revoked: false, signedInAs: null, ...over,
});
async function setup() {
  const store = new InMemoryProStore(), devices = new InMemoryDeviceStore();
  const deps: DeviceDeps = { store, provider: new StubProvider(), now: () => T0, devices };
  await store.saveSubscription(sub('owner-a')); await store.saveSubscription(sub('owner-b')); await store.saveSubscription(sub('free-owner', { status: 'expired', currentPeriodEnd: new Date(T0 - 40 * DAY).toISOString() }));
  devices.rows.set('owner-a', [device('phone-1', { name: 'This phone', signedInAs: 'Owner (Owner)' }), device('tablet-1', { name: 'Counter tablet', lastSeenAt: new Date(T0 - 5 * 60_000).toISOString() })]);
  devices.rows.set('owner-b', [device('b-phone', { clubId: 'club-2' })]);
  return { deps, devices };
}
const refused = async (promise: Promise<unknown>, code: string) => assert.rejects(promise, (error: unknown) => error instanceof ProError && error.code === code);

test('an owner sees their own devices, with online only for a phone that synced in the last 90 seconds', async () => {
  const { deps } = await setup();
  const { devices, limit } = await listDevices(deps, 'owner-a');
  assert.equal(limit, 5);
  assert.deepEqual(devices.map(d => [d.id, d.online]), [['phone-1', true], ['tablet-1', false]]);
  assert.equal(ONLINE_WINDOW_MS, 90_000);
  assert.equal(devices[0].signedInAs, 'Owner (Owner)');
});

test('another owner’s device cannot be seen, renamed or signed out', async () => {
  const { deps, devices } = await setup();
  assert.ok(!(await listDevices(deps, 'owner-a')).devices.some(d => d.id === 'b-phone'));
  await refused(renameDevice(deps, 'owner-a', 'b-phone', { name: 'Mine now' }), 'NOT_FOUND');
  await refused(signOutDevice(deps, 'owner-a', 'b-phone'), 'NOT_FOUND');
  assert.equal(devices.rows.get('owner-b')![0].name, 'b-phone');
  assert.equal(devices.rows.get('owner-b')![0].revoked, false);
});

test('a Free or paused owner gets PRO_REQUIRED from every device route', async () => {
  const { deps } = await setup();
  await refused(listDevices(deps, 'free-owner'), 'PRO_REQUIRED');
  await refused(renameDevice(deps, 'free-owner', 'x', { name: 'A' }), 'PRO_REQUIRED');
  await refused(signOutDevice(deps, 'free-owner', 'x'), 'PRO_REQUIRED');
  await refused(listDevices(deps, 'nobody'), 'PRO_REQUIRED');
});

test('renaming trims, rejects blank and over-long names and strips control characters', async () => {
  const { deps, devices } = await setup();
  assert.equal((await renameDevice(deps, 'owner-a', 'tablet-1', { name: '  Front desk  ' })).name, 'Front desk');
  assert.equal(devices.rows.get('owner-a')![1].name, 'Front desk');
  await refused(renameDevice(deps, 'owner-a', 'tablet-1', { name: '   ' }), 'INVALID_NAME');
  await refused(renameDevice(deps, 'owner-a', 'tablet-1', { name: 'x'.repeat(41) }), 'INVALID_NAME');
  await refused(renameDevice(deps, 'owner-a', 'tablet-1', {}), 'INVALID_NAME');
  assert.equal(cleanDeviceName('Back\u0000 desk\n'), 'Back desk');
  assert.equal(cleanLabel(42, 10), '');
  assert.equal(cleanLabel('Galaxy A15 with a long label', 10), 'Galaxy A15');
});

test('signing a device out removes it from the list, keeps the record, and a second sign-out is NOT_FOUND', async () => {
  const { deps, devices } = await setup();
  await signOutDevice(deps, 'owner-a', 'tablet-1');
  assert.deepEqual((await listDevices(deps, 'owner-a')).devices.map(d => d.id), ['phone-1']);
  assert.equal(devices.rows.get('owner-a')!.length, 2);
  assert.equal(devices.rows.get('owner-a')![1].revoked, true);
  await refused(signOutDevice(deps, 'owner-a', 'tablet-1'), 'NOT_FOUND');
  await refused(renameDevice(deps, 'owner-a', 'tablet-1', { name: 'Back' }), 'NOT_FOUND');
});

test('the device limit counts only active devices, lets a signed-in phone sign in again, and refuses the sixth', () => {
  const e = entitlementFor(sub('o'), DEFAULT_PLANS, T0, []);
  assert.equal(e.limits.devices, 5);
  const fiveActive = [1, 2, 3, 4, 5].map(i => ({ revoked: false, id: 'd' + i }));
  assert.equal(activeDevices([...fiveActive, { revoked: true }]), 5);
  assert.doesNotThrow(() => assertDeviceSlot(e, 4, false));
  assert.throws(() => assertDeviceSlot(e, 5, false), (error: unknown) => error instanceof ProError && error.status === 402 && error.code === 'LIMIT_REACHED');
  assert.doesNotThrow(() => assertDeviceSlot(e, 5, true));
});

test('a paused owner is back to one device, so a second phone is refused', () => {
  const paused = entitlementFor(sub('o', { status: 'expired', currentPeriodEnd: new Date(T0 - 40 * DAY).toISOString() }), DEFAULT_PLANS, T0, []);
  assert.equal(paused.limits.devices, 1);
  assert.throws(() => assertDeviceSlot(paused, 1, false), (error: unknown) => error instanceof ProError && error.code === 'LIMIT_REACHED');
});
