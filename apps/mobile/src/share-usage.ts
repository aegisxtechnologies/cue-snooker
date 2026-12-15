// The Free app's "Share my area and basic usage" choice. Off by default. Turning it on or off asks for the account password,
// trades it for a short-lived token, makes one request and drops the token, so nothing is sent without the owner signing in.
// Only the club name, city, an area the owner types, the table count and bills per day (last 7 days) leave the phone.
import { shareCounts } from '../../../src/core/owner-share';
import { DEFAULT_SERVER_URL, ownerAccessToken } from './club-signup';

const KEY = 'cue.shareUsage';
export const sharingOn = (): boolean => { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } };
const remember = (on: boolean) => { try { if (on) localStorage.setItem(KEY, '1'); else localStorage.removeItem(KEY); } catch { /* the server copy is the truth */ } };

export interface ShareSource {
  email: string; clubName: string; city: string;
  data: { tables: readonly unknown[]; logs: readonly { timestamp: string }[] };
}

/** Turns sharing on (with the current counts) or off (which deletes what was shared). Resolves when the server has accepted it. */
export async function setSharing(on: boolean, source: ShareSource, password: string, area: string, now = Date.now()): Promise<void> {
  const base = DEFAULT_SERVER_URL.replace(/\/+$/, '');
  if (!base) throw new Error('The CueCloud server isn’t set up in this build.');
  const token = await ownerAccessToken(source.email, password);
  const body = on ? { share: true, clubName: source.clubName, city: source.city, area: area.trim(), appVersion: '', ...shareCounts(source.data, now) } : { share: false };
  let response: Response;
  try {
    response = await fetch(base + '/api/owner/share', { method: 'PUT', cache: 'no-store', signal: AbortSignal.timeout(20000),
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify(body) });
  } catch { throw new Error('No connection. Connect to the internet and try again.'); }
  if (!response.ok) {
    const json = await response.json().catch(() => ({})) as { error?: string };
    throw new Error(json.error ?? 'Something went wrong. Try again.');
  }
  remember(on);
}
