// Pure rules behind the owner console Clubs list (A2) and Club detail (A3). No I/O.
import { accountingReport, clubDay, csvCell, dayStart } from './accounting';
import { rs, type ClubCategory } from './admin-overview';
import type { State } from './club-sync';
import { DEFAULT_PLANS, entitlementFor, paymentLateness, type Entitlement, type PlanConfig, type SubscriptionRecord } from './entitlements';

const DAY = 86_400_000;
export const CLUBS_PAGE_SIZE = 25;
export const CLUB_TABS = ['all', 'pro', 'trial', 'free', 'at_risk'] as const;
export type ClubTab = typeof CLUB_TABS[number];
export type HealthStatus = 'healthy' | 'watch' | 'at_risk';

/** One club as stored: a website club or an extra Pro club, with its cloud copy when it has synced. */
export interface AdminClubRecord {
  id: string; name: string; city: string; source: 'website' | 'pro'; suspended: boolean; joinedAt: string;
  ownerId: string | null; ownerName: string; ownerPhone: string;
  state: State | null; /** Tables on the website database, used when the club has no cloud copy. */ websiteTables: number; lastSync: string | null;
}
export interface Health { score: number; status: HealthStatus; reasons: string[] }

/**
 * Health is a plain score out of 100, so it can be explained: 60 off for no sync in 7 days (or never), 25 off for 2 to 7 days,
 * 15 off when a club that has synced logged no bills in the last 7 days, 30 to 40 off for a late payment.
 * 70 and over is healthy, 40 to 69 watch, below 40 at risk. Free clubs work offline and have no health.
 */
export function clubHealth(input: { category: ClubCategory; lastSync: string | null; bills7: number; daysLate: number | null }, now: number): Health | null {
  if (input.category === 'free') return null;
  const reasons: string[] = [];
  let score = 100;
  const age = input.lastSync ? Math.floor((now - Date.parse(input.lastSync)) / DAY) : null;
  if (age === null) { score -= 60; reasons.push('Has not synced yet'); }
  else if (age >= 7) { score -= 60; reasons.push('No sync for ' + age + ' days'); }
  else if (age >= 2) { score -= 25; reasons.push('No sync for ' + age + ' days'); }
  if (age !== null && input.bills7 === 0) { score -= 15; reasons.push('No bills in the last 7 days'); }
  if (input.daysLate !== null) { score -= 30 + Math.min(10, input.daysLate); reasons.push('Payment ' + (input.daysLate === 0 ? 'due today' : input.daysLate + (input.daysLate === 1 ? ' day late' : ' days late'))); }
  score = Math.max(0, score);
  return { score, status: score >= 70 ? 'healthy' : score >= 40 ? 'watch' : 'at_risk', reasons };
}

/** Bills logged on each of the last `days` club days (Karachi), oldest first, ending today. */
export function billsByDay(state: State | null, days: number, now: number) {
  const counts = new Map<string, number>();
  const today = dayStart(clubDay(now));
  // Bills before the first day of the window cannot be counted, so skip them before the (slower) day lookup.
  const from = today - (days - 1) * DAY;
  for (const log of state?.logs ?? []) {
    if (!(Date.parse(log.timestamp) >= from)) continue;
    const day = clubDay(log.timestamp);
    counts.set(day, (counts.get(day) ?? 0) + 1);
  }
  return Array.from({ length: days }, (_, i) => { const date = clubDay(today - (days - 1 - i) * DAY); return { date, bills: counts.get(date) ?? 0 }; });
}
const sum = (values: { bills: number }[]) => values.reduce((total, row) => total + row.bills, 0);

export interface AdminClubRow {
  id: string; name: string; city: string; source: 'website' | 'pro'; suspended: boolean; category: ClubCategory;
  ownerName: string; lastSync: string | null; tables: number; salesToday: number | null; health: Health | null; joinedAt: string;
}
interface Context { entitlements: Map<string, Entitlement>; now: number }
export function adminClubContext(subscriptions: readonly SubscriptionRecord[], plans: readonly PlanConfig[] | undefined, now: number): Context {
  return { entitlements: new Map(subscriptions.map(sub => [sub.ownerId, entitlementFor(sub, plans ?? DEFAULT_PLANS, now)])), now };
}
function categoryOf(entitlement: Entitlement | undefined): ClubCategory {
  if (!entitlement?.pro) return 'free';
  return entitlement.trial ? 'trial' : entitlement.planKey === 'pro_yearly' ? 'pro_yearly' : 'pro_monthly';
}

export function buildClubRow(club: AdminClubRecord, { entitlements, now }: Context): AdminClubRow {
  const entitlement = club.ownerId ? entitlements.get(club.ownerId) : undefined;
  const category = categoryOf(entitlement);
  const last7 = sum(billsByDay(club.state, 7, now));
  const late = entitlement?.pro ? paymentLateness(entitlement, now) : null;
  const today = dayStart(clubDay(now));
  return {
    id: club.id, name: club.name, city: club.city.trim(), source: club.source, suspended: club.suspended, category, ownerName: club.ownerName,
    lastSync: club.lastSync, tables: club.state ? club.state.tables.length : club.websiteTables, joinedAt: club.joinedAt,
    salesToday: club.state ? accountingReport(club.state, today, today + DAY, now).sales : null,
    health: clubHealth({ category, lastSync: club.lastSync, bills7: last7, daysLate: late?.daysLate ?? null }, now),
  };
}
export const buildClubRows = (clubs: readonly AdminClubRecord[], context: Context) =>
  clubs.map(club => buildClubRow(club, context)).sort((a, b) => (b.lastSync ?? '').localeCompare(a.lastSync ?? '') || a.name.localeCompare(b.name));

const inTab = (row: AdminClubRow, tab: ClubTab) =>
  tab === 'all' || (tab === 'pro' ? row.category === 'pro_monthly' || row.category === 'pro_yearly' : tab === 'at_risk' ? row.health?.status === 'at_risk' : row.category === tab);
export interface ClubQuery { tab: ClubTab; city: string; page: number }
export function parseClubQuery(params: URLSearchParams): ClubQuery {
  const tab = params.get('tab') as ClubTab;
  const page = Math.floor(Number(params.get('page')));
  return { tab: CLUB_TABS.includes(tab) ? tab : 'all', city: params.get('city') ?? '', page: Number.isFinite(page) && page > 0 ? page : 1 };
}
export function listClubs(rows: readonly AdminClubRow[], { tab, city, page }: ClubQuery, pageSize = CLUBS_PAGE_SIZE) {
  const inCity = city ? rows.filter(row => row.city === city) : rows;
  const counts = Object.fromEntries(CLUB_TABS.map(key => [key, inCity.filter(row => inTab(row, key)).length])) as Record<ClubTab, number>;
  const matching = inCity.filter(row => inTab(row, tab));
  const pages = Math.max(1, Math.ceil(matching.length / pageSize));
  const current = Math.min(page, pages);
  return { rows: matching.slice((current - 1) * pageSize, current * pageSize), total: matching.length, counts, page: current, pages,
    cities: [...new Set(rows.map(row => row.city).filter(Boolean))].sort((a, b) => a.localeCompare(b)) };
}

export const CATEGORY_LABEL: Record<ClubCategory, string> = { pro_monthly: 'Pro', pro_yearly: 'Pro', trial: 'Trial', free: 'Free' };
export const HEALTH_LABEL: Record<HealthStatus, string> = { healthy: 'Healthy', watch: 'Watch', at_risk: 'At risk' };
export function clubsCsv(rows: readonly AdminClubRow[]) {
  const table = [['Club', 'City', 'Plan', 'Health', 'Health score', 'Last sync (UTC)', 'Tables', 'Sales today (PKR)', 'Owner', 'Joined (UTC)', 'Suspended'],
    ...rows.map(row => [row.name, row.city, CATEGORY_LABEL[row.category], row.health ? HEALTH_LABEL[row.health.status] : '', row.health?.score ?? '',
      row.lastSync ?? '', row.tables, row.salesToday ?? '', row.ownerName, row.joinedAt, row.suspended ? 'yes' : 'no'])];
  return '﻿' + table.map(line => line.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

/** Days since a time as the list shows it: "2 min ago", "3 hr ago", "9 days ago". */
export function agoShort(iso: string | null, now: number) {
  if (!iso) return 'Never';
  const minutes = Math.max(0, Math.floor((now - Date.parse(iso)) / 60_000));
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return minutes + ' min ago';
  if (minutes < 1440) return Math.floor(minutes / 60) + ' hr ago';
  const days = Math.floor(minutes / 1440);
  return days === 1 ? '1 day ago' : days + ' days ago';
}

/** wa.me link for a Pakistani or international number, or null when the number is missing or cannot be a phone number. */
export function whatsappLink(phone: string) {
  const digits = phone.replace(/\D/g, '');
  const international = digits.startsWith('00') ? digits.slice(2) : digits.startsWith('0') ? '92' + digits.slice(1) : digits;
  return international.length >= 10 && international.length <= 15 ? 'https://wa.me/' + international : null;
}

// ---- Club detail (A3) ----
export interface ClubDevice { name: string; appVersion: string; lastSeen: string | null }
export interface ClubActivity { at: string; text: string }
export interface ClubDetailInput {
  club: AdminClubRecord; devices: readonly ClubDevice[]; staffAccounts: number;
  payments: readonly { receivedAt: string; amountRs: number; method: string }[];
  audits: readonly { createdAt: string; action: string; details: string }[];
}
const AUDIT_TEXT: Record<string, string> = { SUSPEND_CLUB: 'Club suspended', UNSUSPEND_CLUB: 'Club reactivated', UPDATE_CLUB: 'Club details changed', RESET_PASSWORD: 'Owner password reset' };
const METHOD_LABEL: Record<string, string> = { google_play: 'Google Play', jazzcash: 'JazzCash', easypaisa: 'Easypaisa', bank: 'Bank transfer', cash: 'Cash' };
export function buildClubDetail(input: ClubDetailInput, context: Context) {
  const { club } = input, { now, entitlements } = context;
  const row = buildClubRow(club, context);
  const entitlement = club.ownerId ? entitlements.get(club.ownerId) : undefined;
  const series = billsByDay(club.state, 14, now);
  const bills7 = sum(series.slice(7)), previous7 = sum(series.slice(0, 7));
  const latestDevice = [...input.devices].filter(device => device.lastSeen).sort((a, b) => b.lastSeen!.localeCompare(a.lastSeen!))[0] ?? null;
  const activity: ClubActivity[] = [
    ...input.payments.map(p => ({ at: p.receivedAt, text: 'Paid ' + rs(p.amountRs) + ' (' + (METHOD_LABEL[p.method] ?? p.method) + ')' })),
    ...input.audits.map(a => ({ at: a.createdAt, text: AUDIT_TEXT[a.action] ?? 'Console change' })),
    ...input.devices.filter(d => d.lastSeen).map(d => ({ at: d.lastSeen!, text: (d.name || 'Device') + ' checked in' })),
  ].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 8);
  const plan = entitlement?.pro ? { name: entitlement.planName + (entitlement.trial ? ' trial' : ''), price: rs(entitlement.priceRs), label: entitlement.periodLabel, end: entitlement.periodEnd } : null;
  return { row, plan, series, bills7, previous7, latestDevice, staffAccounts: input.staffAccounts, devices: input.devices, activity,
    owner: { name: club.ownerName, phone: club.ownerPhone } };
}
export type ClubDetail = ReturnType<typeof buildClubDetail>;
