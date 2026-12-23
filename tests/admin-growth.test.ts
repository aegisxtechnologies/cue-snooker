import assert from 'node:assert/strict';
import test from 'node:test';
import { boardColumns, buildFunnel, parseCsv, parseLeadsCsv, validateLead, validateStageMove, type Lead } from '../src/core/admin-growth';
import type { AdminClubRecord } from '../src/core/admin-clubs';
import { DEFAULT_PLANS, entitlementFor, ProError, type SubscriptionRecord } from '../src/core/entitlements';
import { emptyState, type State } from '../src/core/club-sync';
import { clubStats } from '../src/core/club-stats';

const NOW = Date.parse('2026-12-14T06:00:00Z');
const day = 86_400_000;
const refused = (run: () => unknown, code: string) => assert.throws(run, (error: unknown) => error instanceof ProError && error.code === code);

test('CSV cells handle quotes, commas, line breaks inside quotes and a leading byte order mark', () => {
  assert.deepEqual(parseCsv('﻿a,b\r\n"x, y","say ""hi"""\n\n"multi\nline",z'), [['a', 'b'], ['x, y', 'say "hi"'], ['multi\nline', 'z']]);
});

test('a lead needs a name and a known stage, and is tidied', () => {
  assert.deepEqual(validateLead({ name: '  Cue  Zone ', city: 'rawalpindi', area: ' Chaklala', rep: 'Ali' }), { name: 'Cue Zone', city: 'Rawalpindi', area: 'Chaklala', rep: 'Ali', note: '', stage: 'visit_planned' });
  refused(() => validateLead({ name: 'X' }), 'INVALID_LEAD');
  refused(() => validateLead({ name: '<b>Club</b>' }), 'INVALID_LEAD');
  refused(() => validateLead({ name: 'Cue Zone', stage: 'maybe' }), 'INVALID_STAGE');
  refused(() => validateLead({ name: 'Cue Zone', note: 'x'.repeat(301) }), 'INVALID_LEAD');
  refused(() => validateLead(null), 'INVALID_LEAD');
  refused(() => validateStageMove({ id: 'a', stage: 'nope' }), 'INVALID_STAGE');
  refused(() => validateStageMove({ id: '', stage: 'won' }), 'INVALID_ID');
});

test('importing reads known columns, maps stage words, and reports rows it skips', () => {
  const csv = 'Club Name,City,Area,Sales Rep,Stage,Extra\nCue Zone,rawalpindi,Chaklala,Abdullah,Demo,x\nPool Palace,Islamabad,G-9,Sara,,y\nCue Zone,Rawalpindi,Other,Ali,,z\nOld Club,Lahore,,,won,q\nBad Stage,Lahore,,,perhaps,q\n,Lahore,,,,q\nTaken,Karachi,,,,q';
  const { leads, skipped } = parseLeadsCsv(csv, [{ name: 'taken', city: 'karachi' }]);
  assert.deepEqual(leads.map(l => [l.name, l.city, l.stage]), [['Cue Zone', 'Rawalpindi', 'demo_done'], ['Pool Palace', 'Islamabad', 'visit_planned'], ['Old Club', 'Lahore', 'won']]);
  assert.deepEqual(skipped.map(s => s.row), [4, 6, 7, 8]);
  assert.match(skipped[0].reason, /Already/);
  assert.match(skipped[1].reason, /Unknown stage/);
});

test('an import with no name column, no rows, or too much is refused as a whole', () => {
  refused(() => parseLeadsCsv('city,area\nLahore,DHA'), 'NO_NAME_COLUMN');
  refused(() => parseLeadsCsv('name\n'), 'EMPTY_IMPORT');
  refused(() => parseLeadsCsv('name\n' + Array.from({ length: 501 }, (_, i) => 'Club ' + i).join('\n')), 'TOO_MANY_ROWS');
  refused(() => parseLeadsCsv('name\n' + 'x'.repeat(200_001)), 'TOO_LARGE');
  assert.equal(parseLeadsCsv('name\n' + Array.from({ length: 500 }, (_, i) => 'Club ' + i).join('\n')).leads.length, 500);
});

test('the board shows the newest leads of each stage with a count of the rest and leaves lost leads out', () => {
  const lead = (id: string, stage: Lead['stage'], at: string) => ({ id, name: id, city: '', area: '', rep: '', note: '', stage, updatedAt: at });
  const columns = boardColumns([lead('a', 'won', '2026-12-01'), lead('b', 'won', '2026-12-05'), lead('c', 'won', '2026-12-03'), lead('d', 'won', '2026-12-02'), lead('e', 'lost', '2026-12-09'), lead('f', 'on_trial', '2026-12-09')]);
  assert.deepEqual(columns.map(c => c.stage), ['visit_planned', 'demo_done', 'on_trial', 'won']);
  const won = columns[3];
  assert.deepEqual([won.total, won.leads.map(l => l.id), won.more], [4, ['b', 'c', 'd'], 1]);
});

const sub = (ownerId: string, trial: boolean): SubscriptionRecord => ({ ownerId, planKey: 'pro_monthly', status: trial ? 'trialing' : 'active', trialEndsAt: trial ? new Date(NOW + 5 * day).toISOString() : null,
  currentPeriodEnd: new Date(NOW + 20 * day).toISOString(), provider: 'manual', providerLabel: null, providerRef: null, priceSnapshotRs: 2500, discountCode: null, activeClubId: null, cancelledAt: null, trialUsed: false, createdAt: new Date(NOW - 20 * day).toISOString() });
const stateWith = (tables: number, billDaysAfterJoin: number[], joined: number): State => {
  const state = emptyState();
  state.tables = Array.from({ length: tables }, (_, i) => ({ id: 't' + i, name: 'T' + i, ownerDeviceId: 'd', rates: {} })) as State['tables'];
  state.logs = billDaysAfterJoin.map((d, i) => ({ id: 'l' + i, sessionId: 's' + i, tableId: 't0', tableName: 'T0', gameType: '10 Ball', loggedBy: { id: 'x', name: 'x' }, gamesCount: 1, cashAmount: 100, rate: 100, initialPaid: 100, timestamp: new Date(joined + d * day).toISOString() })) as State['logs'];
  return state;
};
const club = (id: string, joinedDaysAgo: number, ownerId: string | null, state: State | null): AdminClubRecord => ({ id, name: id, city: '', source: 'website', suspended: false, joinedAt: new Date(NOW - joinedDaysAgo * day).toISOString(), ownerId, ownerName: '', ownerPhone: '', stats: state ? clubStats(state, 0, NOW) : null, websiteTables: 0, lastSync: null });

test('the funnel counts only clubs from the last 30 days and only steps the server can see', () => {
  const joined = (ago: number) => NOW - ago * day;
  const clubs = [
    club('new-active-pro', 20, 'p', stateWith(2, [0, 8], joined(20))), club('new-billed', 10, 'q', stateWith(1, [1], joined(10))), club('new-table', 5, 'r', stateWith(1, [], joined(5))),
    club('new-empty', 2, 's', stateWith(0, [], joined(2))), club('trial', 3, 't', stateWith(1, [], joined(3))), club('old', 90, 'u', stateWith(3, [0, 30], joined(90))), club('no-owner', 1, null, null),
  ];
  const entitlements = new Map([['p', entitlementFor(sub('p', false), DEFAULT_PLANS, NOW)], ['t', entitlementFor(sub('t', true), DEFAULT_PLANS, NOW)]]);
  const { steps } = buildFunnel(clubs, entitlements, NOW);
  assert.deepEqual(steps.map(s => s.count), [5, 4, 2, 1, 1]);
  assert.deepEqual(steps.map(s => s.percent), [100, 80, 40, 20, 20]);
  assert.deepEqual(buildFunnel([], new Map(), NOW).steps.map(s => s.percent), [0, 0, 0, 0, 0]);
});
