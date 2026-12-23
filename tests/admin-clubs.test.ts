import assert from 'node:assert/strict';
import test from 'node:test';
import {
  adminClubContext, agoShort, billsByDay, buildClubDetail, buildClubRows, clubHealth, clubsCsv, listClubs, parseClubQuery, whatsappLink, type AdminClubRecord,
} from '../src/core/admin-clubs';
import { emptyState, type State } from '../src/core/club-sync';
import { clubStats } from '../src/core/club-stats';
import type { SubscriptionRecord } from '../src/core/entitlements';

const DAY = 86_400_000;
const NOW = Date.parse('2026-12-14T10:00:00Z');
const iso = (days: number, hours = 0) => new Date(NOW + days * DAY + hours * 3_600_000).toISOString();

const sub = (ownerId: string, over: Partial<SubscriptionRecord> = {}): SubscriptionRecord => ({
  ownerId, planKey: 'pro_monthly', status: 'active', trialEndsAt: null, currentPeriodEnd: iso(10), provider: 'manual', providerLabel: 'JazzCash',
  providerRef: null, priceSnapshotRs: 2500, discountCode: null, activeClubId: null, cancelledAt: null, trialUsed: true, createdAt: iso(-60), ...over,
});
const withBills = (...stamps: { at: string; cash: number }[]): State => ({
  ...emptyState(), tables: [{ id: 't1' } as never, { id: 't2' } as never],
  logs: stamps.map((s, i) => ({ id: 'l' + i, sessionId: 's' + i, tableId: 't1', tableName: 'Table 1', gameType: '6 Ball' as never, gamesCount: 1, cashAmount: s.cash, initialPaid: s.cash, timestamp: s.at })),
});
/** Figures as the server saves them at the last sync, one hour ago. */
const figures = (state: State) => clubStats(state, 0, NOW - 3_600_000);
const club = (id: string, ownerId: string | null, over: Partial<AdminClubRecord> = {}): AdminClubRecord => ({
  id, name: 'Club ' + id, city: 'Rawalpindi', source: 'website', suspended: false, joinedAt: iso(-90), ownerId, ownerName: 'Owner ' + id, ownerPhone: '+92 300 0000001',
  stats: figures(withBills({ at: iso(0, -1), cash: 500 })), websiteTables: 4, lastSync: iso(0, -1), ...over,
});
const context = (subs: SubscriptionRecord[]) => adminClubContext(subs, undefined, NOW);

test('a Free club has no health because it works offline', () => {
  assert.equal(clubHealth({ category: 'free', lastSync: null, bills7: 0, daysLate: null }, NOW), null);
});

test('health explains its score: fresh sync is healthy, two days is watch, nine days with no bills is at risk', () => {
  const at = (days: number, bills7: number, daysLate: number | null = null) => clubHealth({ category: 'pro_monthly', lastSync: iso(-days), bills7, daysLate }, NOW)!;
  assert.deepEqual([at(0, 5).score, at(0, 5).status], [100, 'healthy']);
  assert.deepEqual([at(3, 5).score, at(3, 5).status], [75, 'healthy']);
  assert.deepEqual([at(3, 0).score, at(3, 0).status], [60, 'watch']);
  assert.deepEqual([at(9, 0).score, at(9, 0).status], [25, 'at_risk']);
  assert.deepEqual(at(9, 0).reasons, ['No sync for 9 days', 'No bills in the last 7 days']);
  assert.equal(at(0, 5, 6).score, 64);
  assert.equal(at(0, 5, 6).status, 'watch');
  const never = clubHealth({ category: 'trial', lastSync: null, bills7: 0, daysLate: null }, NOW)!;
  assert.deepEqual([never.score, never.status, never.reasons], [40, 'watch', ['Has not synced yet']]);
});

test('bills per day cover the last N Karachi days ending today, oldest first', () => {
  const state = withBills({ at: iso(0, -1), cash: 1 }, { at: iso(0, -2), cash: 1 }, { at: iso(-1), cash: 1 }, { at: iso(-20), cash: 1 });
  const days = billsByDay(figures(state), 3, NOW);
  assert.deepEqual(days.map(row => row.date), ['2026-12-12', '2026-12-13', '2026-12-14']);
  assert.deepEqual(days.map(row => row.bills), [0, 1, 2]);
  assert.deepEqual(billsByDay(null, 2, NOW).map(row => row.bills), [0, 0]);
});

test('rows take the owner plan, today sales from synced bills and the website table count when there is no cloud copy', () => {
  const rows = buildClubRows([
    club('pro', 'o1'), club('free', null, { stats: null, lastSync: null, websiteTables: 7 }),
    club('old', 'o2', { lastSync: iso(-9), stats: clubStats(withBills({ at: iso(-9), cash: 500 }), 0, Date.parse(iso(-9))) }),
  ], context([sub('o1'), sub('o2')]));
  const byId = Object.fromEntries(rows.map(row => [row.id, row]));
  assert.equal(byId.pro.category, 'pro_monthly');
  assert.equal(byId.pro.salesToday, 500);
  assert.equal(byId.pro.tables, 2);
  assert.equal(byId.pro.health?.status, 'healthy');
  assert.deepEqual([byId.free.category, byId.free.tables, byId.free.salesToday, byId.free.health], ['free', 7, null, null]);
  assert.equal(byId.old.health?.status, 'at_risk');
  assert.deepEqual(rows.map(row => row.id), ['pro', 'old', 'free']);
});

test('tabs count each group, the city filter narrows them, and pages are clamped', () => {
  const rows = buildClubRows([
    club('a', 'o1'), club('b', 'o1', { city: 'Karachi' }), club('c', 'o2'), club('d', null, { stats: null, lastSync: null }),
    club('e', 'o3', { lastSync: iso(-9), stats: clubStats(withBills({ at: iso(-9), cash: 1 }), 0, Date.parse(iso(-9))) }),
  ], context([sub('o1'), sub('o2', { status: 'trialing', trialEndsAt: iso(5), currentPeriodEnd: null }), sub('o3')]));
  const all = listClubs(rows, { tab: 'all', city: '', page: 1 });
  assert.deepEqual(all.counts, { all: 5, pro: 3, trial: 1, free: 1, at_risk: 1 });
  assert.deepEqual(all.cities, ['Karachi', 'Rawalpindi']);
  assert.deepEqual(listClubs(rows, { tab: 'at_risk', city: '', page: 1 }).rows.map(row => row.id), ['e']);
  const karachi = listClubs(rows, { tab: 'all', city: 'Karachi', page: 1 });
  assert.deepEqual([karachi.total, karachi.counts.pro], [1, 1]);
  const unknown = listClubs(rows, { tab: 'all', city: '<b>Nowhere</b>', page: 1 });
  assert.deepEqual([unknown.city, unknown.total], ['', 5], 'a city nobody is in is ignored, so it cannot appear in the page or empty the list');
  assert.equal(karachi.city, 'Karachi');
  const paged = listClubs(rows, { tab: 'all', city: '', page: 99 }, 2);
  assert.deepEqual([paged.page, paged.pages, paged.rows.length], [3, 3, 1]);
});

test('query strings fall back to safe defaults', () => {
  assert.deepEqual(parseClubQuery(new URLSearchParams('tab=bogus&page=-3')), { tab: 'all', city: '', page: 1 });
  assert.deepEqual(parseClubQuery(new URLSearchParams('tab=at_risk&city=Lahore&page=2')), { tab: 'at_risk', city: 'Lahore', page: 2 });
});

test('the CSV export quotes values and does not invent health for Free clubs', () => {
  const rows = buildClubRows([club('a', 'o1', { name: 'Cue, "Masters"' }), club('f', null, { stats: null, lastSync: null }),
    club('x', null, { name: '=HYPERLINK("http://evil")' })], context([sub('o1')]));
  const lines = clubsCsv(rows).replace('﻿', '').split('\r\n');
  assert.ok(lines[0].includes('"Sales today (PKR)"'));
  assert.ok(lines.some(line => line.startsWith('"Cue, ""Masters""",')));
  assert.ok(lines.some(line => line.startsWith('"Club f","Rawalpindi","Free","","","",')));
  assert.ok(lines.some(line => line.startsWith('"\'=HYPERLINK')), 'a club name that starts with = must not become a spreadsheet formula');
});

test('ago text matches the list: minutes, hours, days and never', () => {
  assert.deepEqual([agoShort(iso(0, -0.04), NOW), agoShort(iso(0, -3), NOW), agoShort(iso(-9), NOW), agoShort(iso(-1), NOW), agoShort(null, NOW)],
    ['2 min ago', '3 hr ago', '9 days ago', '1 day ago', 'Never']);
});

test('the owner WhatsApp link accepts local and international numbers and refuses junk', () => {
  assert.equal(whatsappLink('+92 300 5551234'), 'https://wa.me/923005551234');
  assert.equal(whatsappLink('0300-5551234'), 'https://wa.me/923005551234');
  assert.equal(whatsappLink('00923005551234'), 'https://wa.me/923005551234');
  assert.equal(whatsappLink(''), null);
  assert.equal(whatsappLink('12345'), null);
});

test('club detail compares this week with last week and lists activity newest first', () => {
  const logs = [...Array(4)].map((_, i) => ({ at: iso(-i), cash: 100 })).concat([...Array(2)].map((_, i) => ({ at: iso(-8 - i), cash: 100 })));
  const detail = buildClubDetail({
    club: club('a', 'o1', { stats: figures(withBills(...logs)) }),
    devices: [{ name: 'Counter tablet', appVersion: '1.3.0', lastSeen: iso(-9) }, { name: "Waqas's phone", appVersion: '1.5.0', lastSeen: iso(0, -1) }],
    staffAccounts: 2,
    payments: [{ receivedAt: iso(-12), amountRs: 2500, method: 'jazzcash' }],
    audits: [{ createdAt: iso(-3), action: 'SUSPEND_CLUB', details: 'ignored' }],
  }, context([sub('o1')]));
  assert.deepEqual([detail.bills7, detail.previous7], [4, 2]);
  assert.equal(detail.series.length, 14);
  assert.equal(detail.latestDevice?.name, "Waqas's phone");
  assert.deepEqual(detail.activity.map(item => item.text), ["Waqas's phone checked in", 'Club suspended', 'Counter tablet checked in', 'Paid Rs 2,500 (JazzCash)']);
  assert.deepEqual([detail.plan?.name, detail.plan?.price, detail.plan?.label], ['Pro monthly', 'Rs 2,500', 'Next payment due']);
  assert.equal(detail.owner.name, 'Owner a');
});
