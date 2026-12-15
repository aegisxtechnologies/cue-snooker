// Pure rules behind the owner console App health page (A10) and the public app config. No I/O.
import type { AdminClubRow } from './admin-clubs';
import { canonicalCity } from './admin-areas';
import { ProError } from './entitlements';

const DAY = 86_400_000;

/** "1.4.0" style versions as numbers. Returns null for anything that is not 1 to 4 dot-separated whole numbers. */
export function parseVersion(value: string): number[] | null {
  const text = value.trim().replace(/^v/i, '');
  if (!/^\d{1,4}(\.\d{1,4}){0,3}$/.test(text)) return null;
  return text.split('.').map(Number);
}
/** Negative when a is older than b. Missing parts count as 0, so 1.4 equals 1.4.0. */
export function compareVersions(a: string, b: string): number {
  const x = parseVersion(a) ?? [], y = parseVersion(b) ?? [];
  for (let i = 0; i < Math.max(x.length, y.length, 1); i++) { const d = (x[i] ?? 0) - (y[i] ?? 0); if (d) return d; }
  return 0;
}

export interface VersionRow { version: string; clubs: number; share: number }
/**
 * Which app version each club runs: the newest version among its devices. Devices that never reported a version are left out,
 * so shares are of the clubs that did.
 */
export function versionUsage(devices: readonly { clubKey: string; appVersion: string }[]) {
  const newest = new Map<string, string>();
  for (const device of devices) {
    if (!parseVersion(device.appVersion)) continue;
    const have = newest.get(device.clubKey);
    if (!have || compareVersions(device.appVersion, have) > 0) newest.set(device.clubKey, device.appVersion.trim().replace(/^v/i, ''));
  }
  const counts = new Map<string, number>();
  for (const version of newest.values()) counts.set(version, (counts.get(version) ?? 0) + 1);
  const total = newest.size;
  const rows: VersionRow[] = [...counts].map(([version, clubs]) => ({ version, clubs, share: Math.round((clubs / total) * 100) }))
    .sort((a, b) => compareVersions(b.version, a.version));
  return { rows, total, newest: rows[0]?.version ?? null, newestShare: rows[0]?.share ?? 0, byClub: newest };
}

/** Clubs whose newest device version is older than the floor. */
export const clubsBelow = (byClub: ReadonlyMap<string, string>, floor: string) =>
  parseVersion(floor) ? [...byClub.values()].filter(version => compareVersions(version, floor) < 0).length : 0;

/** Checks the oldest allowed version: empty clears the floor, otherwise 1 to 4 dot-separated whole numbers. */
export function validateMinVersion(body: unknown): string {
  const value = (body as { version?: unknown } | null)?.version;
  if (typeof value !== 'string') throw new ProError(400, 'INVALID_VERSION', 'Enter a version such as 1.3.2, or leave it empty.');
  const text = value.trim().replace(/^v/i, '');
  if (text === '') return '';
  if (!parseVersion(text)) throw new ProError(400, 'INVALID_VERSION', 'Enter a version such as 1.3.2, or leave it empty.');
  return text;
}

export const AUDIENCES = ['all', 'pro', 'city'] as const;
export type Audience = typeof AUDIENCES[number];
export interface AnnouncementInput { message: string; audience: Audience; city: string }
export function validateAnnouncement(body: unknown): AnnouncementInput {
  const value = body as { message?: unknown; audience?: unknown; city?: unknown } | null;
  if (!value || typeof value !== 'object') throw new ProError(400, 'INVALID_ANNOUNCEMENT', 'Write a message and choose who gets it.');
  const message = typeof value.message === 'string' ? value.message.replace(/\s+/g, ' ').trim() : '';
  if (!message || message.length > 280) throw new ProError(400, 'INVALID_MESSAGE', 'The message must be 1 to 280 characters.');
  if (/[\u0000-\u001f<>]/.test(message)) throw new ProError(400, 'INVALID_MESSAGE', 'The message contains characters that are not allowed.');
  if (!(AUDIENCES as readonly string[]).includes(value.audience as string)) throw new ProError(400, 'INVALID_AUDIENCE', 'Choose all clubs, Pro clubs or a city.');
  const audience = value.audience as Audience;
  const city = audience === 'city' ? canonicalCity(typeof value.city === 'string' ? value.city : '') : '';
  if (audience === 'city' && (city.length < 2 || city.length > 60)) throw new ProError(400, 'INVALID_CITY', 'Enter the city that should get this message.');
  return { message, audience, city };
}

export interface Announcement { id: string; message: string; audience: Audience; city: string; createdAt: string; endsAt: string | null }
/** Whether a club should see an announcement. A message that has ended is never shown. */
export function announcementApplies(a: Announcement, club: { pro: boolean; city: string }, now: number): boolean {
  if (a.endsAt && Date.parse(a.endsAt) <= now) return false;
  return a.audience === 'all' || (a.audience === 'pro' && club.pro) || (a.audience === 'city' && !!club.city && canonicalCity(club.city) === canonicalCity(a.city));
}

export interface Problem { clubId: string; club: string; text: string; level: 'open' | 'watch' }
/** Problems the console can see today, taken from each club's health reasons. Worst clubs first, at most `limit`. */
export function recentProblems(rows: readonly AdminClubRow[], limit = 8): Problem[] {
  const out: (Problem & { score: number })[] = [];
  for (const row of rows) {
    if (!row.health || row.health.status === 'healthy') continue;
    for (const reason of row.health.reasons) out.push({ clubId: row.id, club: row.name, text: reason, level: row.health.status === 'at_risk' ? 'open' : 'watch', score: row.health.score });
  }
  return out.sort((a, b) => a.score - b.score || a.club.localeCompare(b.club)).slice(0, limit).map(({ score: _score, ...rest }) => rest);
}

/** Paying or trialling clubs that have not synced for over 24 hours. Free clubs work offline, so they are not counted. */
export function offlineOver24h(rows: readonly AdminClubRow[], now: number) {
  return rows.filter(row => row.category !== 'free' && (!row.lastSync || now - Date.parse(row.lastSync) > DAY)).length;
}

/** What the app asks for at start-up. Public data only: a version floor and messages meant for clubs. */
export function appConfig(input: { minVersion: string; version: string; announcements: readonly Announcement[]; club: { pro: boolean; city: string }; now: number }) {
  return {
    minAppVersion: input.minVersion || null,
    updateRequired: !!input.minVersion && !!parseVersion(input.version) && compareVersions(input.version, input.minVersion) < 0,
    announcements: input.announcements.filter(a => announcementApplies(a, input.club, input.now)).slice(0, 3).map(a => ({ id: a.id, message: a.message })),
  };
}
