// What the CueCloud server tells every app at start-up: the oldest app version it still accepts, and messages for clubs.
// Public data, fetched without signing in. Nothing here blocks the app when the phone is offline or the server is down:
// a failed fetch changes nothing, and the last answer is remembered so an update screen cannot be dodged by going offline.
import { compareVersions, parseVersion } from '../../../src/core/admin-health';
import { DEFAULT_SERVER_URL } from './club-signup';

const FLOOR_KEY = 'cue.minAppVersion', SEEN_KEY = 'cue.seenAnnouncements';
export interface AppNotice { id: string; message: string }
export interface AppConfigResult { minAppVersion: string | null; announcements: AppNotice[] }

const read = (key: string) => { try { return localStorage.getItem(key); } catch { return null; } };
const write = (key: string, value: string | null) => { try { if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value); } catch { /* remembering is a convenience */ } };

/** True when this app is older than the oldest version the server allows. An app with no readable version is never locked out. */
export function needsUpdate(version: string, minVersion: string | null): boolean {
  return !!minVersion && !!parseVersion(minVersion) && !!parseVersion(version) && compareVersions(version, minVersion) < 0;
}
/** The version floor remembered from the last time the server was reached. */
export const rememberedFloor = (): string | null => read(FLOOR_KEY);

export async function fetchAppConfig(version: string, plan: { pro: boolean; city: string }): Promise<AppConfigResult | null> {
  const base = DEFAULT_SERVER_URL.replace(/\/+$/, '');
  if (!base) return null;
  try {
    const query = new URLSearchParams({ version, pro: plan.pro ? '1' : '0', city: plan.city.slice(0, 60) });
    const response = await fetch(base + '/api/app/config?' + query, { cache: 'no-store', signal: AbortSignal.timeout(8000) });
    if (!response.ok) return null;
    const json = await response.json() as { minAppVersion?: unknown; announcements?: unknown };
    const minAppVersion = typeof json.minAppVersion === 'string' ? json.minAppVersion : null;
    write(FLOOR_KEY, minAppVersion);
    const announcements = Array.isArray(json.announcements)
      ? json.announcements.flatMap((row): AppNotice[] => row && typeof row.id === 'string' && typeof row.message === 'string' ? [{ id: row.id, message: row.message.slice(0, 280) }] : []).slice(0, 3) : [];
    return { minAppVersion, announcements };
  } catch { return null; }
}

/** Announcements this phone has not dismissed yet. */
export function unseen(notices: readonly AppNotice[]): AppNotice[] {
  let seen: string[] = [];
  try { seen = JSON.parse(read(SEEN_KEY) ?? '[]') as string[]; } catch { /* start fresh */ }
  return notices.filter(notice => !seen.includes(notice.id));
}
export function dismiss(id: string) {
  let seen: string[] = [];
  try { seen = JSON.parse(read(SEEN_KEY) ?? '[]') as string[]; } catch { /* start fresh */ }
  write(SEEN_KEY, JSON.stringify([...seen.filter(item => item !== id), id].slice(-50)));
}
