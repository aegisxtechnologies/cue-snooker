import assert from 'node:assert/strict';
import test from 'node:test';
import { announcementApplies, appConfig, clubsBelow, compareVersions, offlineOver24h, parseVersion, recentProblems, validateAnnouncement, validateMinVersion, versionUsage, type Announcement } from '../src/core/admin-health';
import type { AdminClubRow } from '../src/core/admin-clubs';
import { ProError } from '../src/core/entitlements';

const NOW = Date.parse('2026-12-14T06:00:00Z');
const refused = (run: () => unknown, code: string) => assert.throws(run, (error: unknown) => error instanceof ProError && error.code === code);

test('versions compare by number, not by text', () => {
  assert.deepEqual(parseVersion('v1.4.0'), [1, 4, 0]);
  assert.equal(parseVersion('1.4.0-beta'), null);
  assert.equal(parseVersion('1.2.3.4.5'), null);
  assert.ok(compareVersions('1.10.0', '1.9.9') > 0);
  assert.equal(compareVersions('1.4', '1.4.0'), 0);
  assert.ok(compareVersions('1.3.2', '1.4.0') < 0);
});

test('version usage takes each club\'s newest device and ignores devices with no version', () => {
  const usage = versionUsage([
    { clubKey: 'a', appVersion: '1.3.0' }, { clubKey: 'a', appVersion: '1.4.0' }, { clubKey: 'b', appVersion: '1.3.2' },
    { clubKey: 'c', appVersion: '1.4.0' }, { clubKey: 'd', appVersion: '' }, { clubKey: 'e', appVersion: 'junk' },
  ]);
  assert.equal(usage.total, 3);
  assert.deepEqual(usage.rows, [{ version: '1.4.0', clubs: 2, share: 67 }, { version: '1.3.2', clubs: 1, share: 33 }]);
  assert.equal(usage.newest, '1.4.0');
  assert.equal(clubsBelow(usage.byClub, '1.4.0'), 1);
  assert.equal(clubsBelow(usage.byClub, 'bad'), 0);
  assert.deepEqual(versionUsage([]).rows, []);
});

test('the oldest allowed version is empty or a real version', () => {
  assert.equal(validateMinVersion({ version: ' v1.3.2 ' }), '1.3.2');
  assert.equal(validateMinVersion({ version: '' }), '');
  refused(() => validateMinVersion({ version: 'soon' }), 'INVALID_VERSION');
  refused(() => validateMinVersion({ version: 5 }), 'INVALID_VERSION');
  refused(() => validateMinVersion(null), 'INVALID_VERSION');
});

test('an announcement needs a short plain message and a clear audience', () => {
  assert.deepEqual(validateAnnouncement({ message: '  Update  soon ', audience: 'all' }), { message: 'Update soon', audience: 'all', city: '' });
  assert.deepEqual(validateAnnouncement({ message: 'Hi', audience: 'city', city: 'lahore' }), { message: 'Hi', audience: 'city', city: 'Lahore' });
  assert.equal(validateAnnouncement({ message: 'Hi', audience: 'pro', city: 'Lahore' }).city, '', 'A city is kept only for a city audience');
  refused(() => validateAnnouncement({ message: '', audience: 'all' }), 'INVALID_MESSAGE');
  refused(() => validateAnnouncement({ message: 'x'.repeat(281), audience: 'all' }), 'INVALID_MESSAGE');
  refused(() => validateAnnouncement({ message: '<script>', audience: 'all' }), 'INVALID_MESSAGE');
  refused(() => validateAnnouncement({ message: 'Hi', audience: 'everyone' }), 'INVALID_AUDIENCE');
  refused(() => validateAnnouncement({ message: 'Hi', audience: 'city', city: '' }), 'INVALID_CITY');
});

const ann = (audience: Announcement['audience'], extra: Partial<Announcement> = {}): Announcement => ({ id: audience, message: 'm', audience, city: 'Lahore', createdAt: '2026-12-01T00:00:00Z', endsAt: null, ...extra });

test('announcements reach the right clubs and stop when they end', () => {
  assert.equal(announcementApplies(ann('all'), { pro: false, city: '' }, NOW), true);
  assert.equal(announcementApplies(ann('pro'), { pro: false, city: '' }, NOW), false);
  assert.equal(announcementApplies(ann('pro'), { pro: true, city: '' }, NOW), true);
  assert.equal(announcementApplies(ann('city'), { pro: false, city: ' lahore' }, NOW), true);
  assert.equal(announcementApplies(ann('city'), { pro: true, city: 'Karachi' }, NOW), false);
  assert.equal(announcementApplies(ann('city'), { pro: true, city: '' }, NOW), false);
  assert.equal(announcementApplies(ann('all', { endsAt: new Date(NOW - 1).toISOString() }), { pro: true, city: '' }, NOW), false);
});

test('the app config says when an update is required and shows at most three messages', () => {
  const many = ['a', 'b', 'c', 'd'].map(id => ({ ...ann('all'), id }));
  const config = appConfig({ minVersion: '1.3.2', version: '1.3.0', announcements: many, club: { pro: false, city: '' }, now: NOW });
  assert.equal(config.updateRequired, true);
  assert.equal(config.announcements.length, 3);
  assert.equal(appConfig({ minVersion: '1.3.2', version: '1.4.0', announcements: [], club: { pro: false, city: '' }, now: NOW }).updateRequired, false);
  assert.equal(appConfig({ minVersion: '', version: '0.1', announcements: [], club: { pro: false, city: '' }, now: NOW }).updateRequired, false);
  assert.equal(appConfig({ minVersion: '1.3.2', version: '', announcements: [], club: { pro: false, city: '' }, now: NOW }).updateRequired, false, 'An app that sends no version is never locked out');
  assert.equal(appConfig({ minVersion: '', version: '1', announcements: [], club: { pro: false, city: '' }, now: NOW }).minAppVersion, null);
});

const row = (id: string, category: AdminClubRow['category'], lastSync: string | null, health: AdminClubRow['health']): AdminClubRow =>
  ({ id, name: 'Club ' + id, city: '', source: 'website', suspended: false, category, ownerName: '', lastSync, tables: 0, salesToday: null, joinedAt: '', health });

test('problems come from unhealthy clubs, worst first, and offline counts skip Free clubs', () => {
  const rows = [
    row('1', 'pro_monthly', new Date(NOW - 9 * 86_400_000).toISOString(), { score: 25, status: 'at_risk', reasons: ['No sync for 9 days', 'No bills in the last 7 days'] }),
    row('2', 'pro_yearly', new Date(NOW - 3 * 86_400_000).toISOString(), { score: 75, status: 'healthy', reasons: [] }),
    row('3', 'trial', new Date(NOW - 3600_000).toISOString(), { score: 60, status: 'watch', reasons: ['Payment due today'] }),
    row('4', 'free', null, null),
  ];
  const problems = recentProblems(rows);
  assert.deepEqual(problems.map(p => [p.club, p.text, p.level]), [['Club 1', 'No sync for 9 days', 'open'], ['Club 1', 'No bills in the last 7 days', 'open'], ['Club 3', 'Payment due today', 'watch']]);
  assert.equal(recentProblems(rows, 1).length, 1);
  assert.equal(offlineOver24h(rows, NOW), 2);
});
