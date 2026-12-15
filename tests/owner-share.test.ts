import assert from 'node:assert/strict';
import test from 'node:test';
import { shareCounts, validateShare } from '../src/core/owner-share';
import { ProError } from '../src/core/entitlements';

const NOW = Date.parse('2026-12-14T06:00:00Z');
const refused = (run: () => unknown) => assert.throws(run, (error: unknown) => error instanceof ProError && error.code === 'INVALID_SHARE');

test('the phone sends only a table count and bills per day over the last 7 days', () => {
  const at = (days: number) => ({ timestamp: new Date(NOW - days * 86_400_000).toISOString() });
  assert.deepEqual(shareCounts({ tables: [1, 2, 3], logs: [at(0.1), at(1), at(6.9), at(8), { timestamp: 'junk' }, { timestamp: new Date(NOW + 5000).toISOString() }] }, NOW), { tables: 3, billsPerDay: 0.4 });
  assert.deepEqual(shareCounts({ tables: [], logs: [] }, NOW), { tables: 0, billsPerDay: 0 });
});

test('sharing off needs nothing else, and sharing on needs a city and sane counts', () => {
  assert.deepEqual(validateShare({ share: false }), { share: false });
  assert.deepEqual(validateShare({ share: true, clubName: ' Crystal  Cue ', city: 'Lahore', area: 'DHA', tables: 4, billsPerDay: 12.34, appVersion: '1.4.0' }),
    { share: true, clubName: 'Crystal Cue', city: 'Lahore', area: 'DHA', tables: 4, billsPerDay: 12.3, appVersion: '1.4.0' });
  refused(() => validateShare(null));
  refused(() => validateShare({ share: 'yes' }));
  refused(() => validateShare({ share: true, clubName: 'A', city: '', area: '', tables: 1, billsPerDay: 1, appVersion: '' }));
  refused(() => validateShare({ share: true, clubName: 'A', city: 'Lahore', area: '', tables: -1, billsPerDay: 1, appVersion: '' }));
  refused(() => validateShare({ share: true, clubName: 'A', city: 'Lahore', area: '', tables: 1.5, billsPerDay: 1, appVersion: '' }));
  refused(() => validateShare({ share: true, clubName: 'A', city: 'Lahore', area: '', tables: 1, billsPerDay: Number.NaN, appVersion: '' }));
  refused(() => validateShare({ share: true, clubName: '<b>', city: 'Lahore', area: '', tables: 1, billsPerDay: 1, appVersion: '' }));
  refused(() => validateShare({ share: true, clubName: 'A', city: 'Lahore', area: 'x'.repeat(61), tables: 1, billsPerDay: 1, appVersion: '' }));
});

test('nothing in the share request can carry a customer name or phone number', () => {
  const shared = validateShare({ share: true, clubName: 'A1', city: 'Lahore', area: '', tables: 1, billsPerDay: 1, appVersion: '', customerName: 'Imran', phone: '0300' }) as Record<string, unknown>;
  assert.deepEqual(Object.keys(shared).sort(), ['appVersion', 'area', 'billsPerDay', 'city', 'clubName', 'share', 'tables']);
});
