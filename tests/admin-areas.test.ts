import assert from 'node:assert/strict';
import test from 'node:test';
import { areaGroups, buildAreas, buildMap, canonicalCity, filterPins, parseMapQuery, pinKind, validateLocation, validateTerritory, type Pin } from '../src/core/admin-areas';
import type { AdminClubRecord, AdminClubRow } from '../src/core/admin-clubs';
import { DEFAULT_PLANS, entitlementFor, ProError, type SubscriptionRecord } from '../src/core/entitlements';

const NOW = Date.parse('2026-12-14T06:00:00Z');
const day = 86_400_000;
const sub = (ownerId: string, planKey: SubscriptionRecord['planKey']): SubscriptionRecord => ({ ownerId, planKey, status: 'active', trialEndsAt: null, currentPeriodEnd: new Date(NOW + 20 * day).toISOString(),
  provider: 'manual', providerLabel: null, providerRef: null, priceSnapshotRs: planKey === 'pro_yearly' ? 25000 : 2500, discountCode: null, activeClubId: null, cancelledAt: null, trialUsed: false, createdAt: new Date(NOW - 60 * day).toISOString() });
const club = (id: string, city: string, ownerId: string | null): AdminClubRecord => ({ id, name: 'Club ' + id, city, source: 'website', suspended: false, joinedAt: new Date(NOW - day).toISOString(), ownerId, ownerName: '', ownerPhone: '', state: null, websiteTables: 0, lastSync: null });
const refused = (run: () => unknown, code: string) => assert.throws(run, (error: unknown) => error instanceof ProError && error.code === code);

test('city names are one spelling: known cities by their proper name, others tidied', () => {
  assert.equal(canonicalCity('  rawalpindi '), 'Rawalpindi');
  assert.equal(canonicalCity('KARACHI'), 'Karachi');
  assert.equal(canonicalCity('dera  ismail khan'), 'Dera Ismail Khan');
  assert.equal(canonicalCity('   '), '');
});

test('areas count clubs and income per city, a paying owner once, and keep a city that only has a target', () => {
  const entitlements = new Map([['a', entitlementFor(sub('a', 'pro_monthly'), DEFAULT_PLANS, NOW)], ['b', entitlementFor(sub('b', 'pro_yearly'), DEFAULT_PLANS, NOW)]]);
  const rows = buildAreas({
    clubs: [club('1', 'rawalpindi', 'a'), club('2', 'Rawalpindi', 'a'), club('3', 'Lahore', 'b'), club('4', 'Lahore', null), club('5', '', null)],
    entitlements, territories: [{ city: 'Quetta', target: 20, rep: '' }, { city: 'Rawalpindi', target: 4, rep: 'Abdullah' }],
    shares: [{ ownerId: 'a', city: 'Rawalpindi' }, { ownerId: 'z', city: 'Karachi' }],
  });
  const by = new Map(rows.map(row => [row.city, row]));
  assert.deepEqual(by.get('Rawalpindi'), { city: 'Rawalpindi', clubs: 2, mrrRs: 2500, rep: 'Abdullah', target: 4, coverage: 0.5 });
  assert.equal(by.get('Lahore')!.mrrRs, 2083, 'A yearly plan counts a twelfth each month');
  assert.equal(by.get('Karachi')!.clubs, 1, 'A shared Free owner counts as a club');
  assert.equal(by.get('No city')!.clubs, 1);
  assert.deepEqual(by.get('Quetta'), { city: 'Quetta', clubs: 0, mrrRs: 0, rep: '', target: 20, coverage: 0 });
  assert.equal(by.get('Lahore')!.coverage, null, 'No target means no coverage figure');
  assert.deepEqual(rows.slice(0, 2).map(r => r.city), ['Lahore', 'Rawalpindi'], 'Cities with the most clubs come first, ties alphabetically');
});

test('coverage never passes 100% when a city has more clubs than its target', () => {
  const rows = buildAreas({ clubs: [club('1', 'Multan', null), club('2', 'Multan', null)], entitlements: new Map(), territories: [{ city: 'Multan', target: 1, rep: '' }], shares: [] });
  assert.equal(rows[0].coverage, 1);
});

test('a territory needs a city, a whole-number target and a short rep', () => {
  assert.deepEqual(validateTerritory({ city: ' lahore ', target: 120, rep: ' Ali   Raza ' }), { city: 'Lahore', target: 120, rep: 'Ali Raza' });
  refused(() => validateTerritory({ city: 'L', target: 1, rep: '' }), 'INVALID_CITY');
  refused(() => validateTerritory({ city: 'Lahore', target: -1, rep: '' }), 'INVALID_TARGET');
  refused(() => validateTerritory({ city: 'Lahore', target: 1.5, rep: '' }), 'INVALID_TARGET');
  refused(() => validateTerritory({ city: 'Lahore', target: Number.NaN, rep: '' }), 'INVALID_TARGET');
  refused(() => validateTerritory({ city: 'Lahore', target: '5', rep: '' }), 'INVALID_TARGET');
  refused(() => validateTerritory({ city: 'Lahore', target: 5, rep: 'x'.repeat(61) }), 'INVALID_REP');
  refused(() => validateTerritory({ city: '<b>x</b>', target: 5, rep: '' }), 'INVALID_CITY');
  refused(() => validateTerritory(null), 'INVALID_TERRITORY');
});

const row = (id: string, city: string, category: AdminClubRow['category'], status?: 'healthy' | 'watch' | 'at_risk', salesToday: number | null = null): AdminClubRow => ({
  id, name: 'Club ' + id, city, source: 'website', suspended: false, category, ownerName: '', lastSync: null, tables: 0, salesToday, joinedAt: '', health: status ? { score: 50, status, reasons: [] } : null });

test('pins: exact positions win, others sit on the city centre marked approximate, unknown cities are not placed', () => {
  const result = buildMap({
    rows: [row('1', 'Karachi', 'pro_monthly', 'healthy'), row('2', 'karachi', 'trial', 'watch'), row('3', 'Atlantis', 'free'), row('4', 'Lahore', 'free')],
    locations: new Map([['1', { lat: 24.9, lng: 67.1, area: 'Clifton' }]]), knownOwners: new Set(['known']),
    shares: [{ ownerId: 'known', city: 'Lahore', name: 'Dup', area: '', lat: null, lng: null }, { ownerId: 'new', city: 'Islamabad', name: 'Shared Club', area: 'F-10', lat: 33.7, lng: 73.0 }, { ownerId: 'nowhere', city: 'Atlantis', name: 'X', area: '', lat: null, lng: null }],
  });
  const by = new Map(result.pins.map(pin => [pin.key, pin]));
  assert.deepEqual([by.get('1')!.lat, by.get('1')!.approximate, by.get('1')!.area], [24.9, false, 'Clifton']);
  assert.equal(by.get('2')!.approximate, true);
  assert.equal(by.get('2')!.lat, 24.8607);
  assert.deepEqual(result.unplaced, [{ key: '3', name: 'Club 3', city: 'Atlantis' }]);
  assert.equal(by.get('owner-new')!.kind, 'free');
  assert.equal(by.get('owner-new')!.approximate, false);
  assert.equal(by.has('owner-known'), false, 'An owner who already has a club is not pinned twice');
  assert.equal(by.has('owner-nowhere'), false);
});

test('pin kind: at risk first, then trial, then free, otherwise Pro', () => {
  assert.equal(pinKind({ category: 'trial', health: { score: 10, status: 'at_risk', reasons: [] } }), 'at_risk');
  assert.equal(pinKind({ category: 'trial', health: null }), 'trial');
  assert.equal(pinKind({ category: 'free', health: null }), 'free');
  assert.equal(pinKind({ category: 'pro_yearly', health: { score: 50, status: 'watch', reasons: [] } }), 'pro');
});

test('filters and area groups work on the pins', () => {
  const pin = (key: string, city: string, area: string, kind: Pin['kind'], salesToday: number | null): Pin => ({ key, name: key, city, area, lat: 0, lng: 0, approximate: false, kind, href: null, salesToday });
  const pins = [pin('a', 'Lahore', 'DHA', 'pro', 100), pin('b', 'Lahore', 'DHA', 'trial', 50), pin('c', 'Lahore', '', 'free', null), pin('d', 'Karachi', 'Clifton', 'pro', 10)];
  assert.deepEqual(filterPins(pins, 'pro', '').map(p => p.key), ['a', 'd']);
  assert.deepEqual(filterPins(pins, 'all', 'Lahore').map(p => p.key), ['a', 'b', 'c']);
  assert.deepEqual(areaGroups(pins, 'Lahore'), [{ area: 'DHA', clubs: 2, salesToday: 150 }, { area: 'Not set', clubs: 1, salesToday: null }]);
  assert.deepEqual(parseMapQuery(new URLSearchParams('plan=trial&city=lahore')), { filter: 'trial', city: 'Lahore' });
  assert.deepEqual(parseMapQuery(new URLSearchParams('plan=bogus')), { filter: 'all', city: '' });
});

test('a position must be numbers inside Pakistan, which catches swapped or mistyped values', () => {
  assert.deepEqual(validateLocation({ clubKey: 'c1', lat: 33.56512345, lng: 73.0169, area: ' Saddar ' }), { clubKey: 'c1', lat: 33.565123, lng: 73.0169, area: 'Saddar' });
  refused(() => validateLocation({ clubKey: 'c1', lat: 73.0, lng: 33.5, area: '' }), 'OUTSIDE_PAKISTAN');
  refused(() => validateLocation({ clubKey: 'c1', lat: 51.5, lng: -0.12, area: '' }), 'OUTSIDE_PAKISTAN');
  refused(() => validateLocation({ clubKey: 'c1', lat: '33.5', lng: 73, area: '' }), 'INVALID_LOCATION');
  refused(() => validateLocation({ clubKey: 'c1', lat: Number.NaN, lng: 73, area: '' }), 'INVALID_LOCATION');
  refused(() => validateLocation({ clubKey: '', lat: 33.5, lng: 73, area: '' }), 'INVALID_LOCATION');
  refused(() => validateLocation({ clubKey: 'c1', lat: 33.5, lng: 73, area: 'x'.repeat(61) }), 'INVALID_AREA');
});
