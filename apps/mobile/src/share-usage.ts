// The Free app's "Share my area and basic usage" choice. It is ticked on the sign-up screen to begin with and can be turned off (or
// back on) in Settings. Changing it later asks for the account password, trades it for a short-lived token, makes one request and
// drops the token, so nothing is sent without the owner signing in. At sign-up the token comes from the email-code step instead.
// Only the club name, city, an area the owner types, the table count and bills per day (last 7 days) leave the phone.
import { shareCounts } from '../../../src/core/owner-share';
import { DEFAULT_SERVER_URL, ownerAccessToken } from './club-signup';

const KEY = 'cue.shareUsage';
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
const phoneStore = (): Store | undefined => { try { return localStorage; } catch { return undefined; } };
export const sharingOn = (store: Store | undefined = phoneStore()): boolean => { try { return store?.getItem(KEY) === '1'; } catch { return false; } };
const remember = (on: boolean, store: Store | undefined = phoneStore()) => { try { if (on) store?.setItem(KEY, '1'); else store?.removeItem(KEY); } catch { /* the server copy is the truth */ } };

/** Where the request goes and how. Only tests change these. */
export interface ShareWire { base?: string; fetcher?: typeof fetch; store?: Store }

export interface ShareData {
  clubName: string; city: string;
  data: { tables: readonly unknown[]; logs: readonly { timestamp: string }[] };
}
export interface ShareSource extends ShareData { email: string }

const serverBase = (wire: ShareWire) => (wire.base ?? DEFAULT_SERVER_URL).replace(/\/+$/, '');
const snapshot = (source: ShareData, area: string, now: number) =>
  ({ share: true, clubName: source.clubName, city: source.city, area: area.trim(), appVersion: '', ...shareCounts(source.data, now) });

async function put(base: string, token: string, body: object, fetcher: typeof fetch): Promise<void> {
  let response: Response;
  try {
    response = await fetcher(base + '/api/owner/share', { method: 'PUT', cache: 'no-store', signal: AbortSignal.timeout(20000),
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify(body) });
  } catch { throw new Error('No connection. Connect to the internet and try again.'); }
  if (!response.ok) {
    const json = await response.json().catch(() => ({})) as { error?: string };
    throw new Error(json.error ?? 'Something went wrong. Try again.');
  }
}

/** Turns sharing on (with the current counts) or off (which deletes what was shared). Resolves when the server has accepted it. */
export async function setSharing(on: boolean, source: ShareSource, password: string, area: string, now = Date.now(), wire: ShareWire = {}): Promise<void> {
  const base = serverBase(wire);
  if (!base) throw new Error('The CueCloud server isn’t set up in this build.');
  const token = await ownerAccessToken(source.email, password);
  await put(base, token, on ? snapshot(source, area, now) : { share: false }, wire.fetcher ?? fetch);
  remember(on, wire.store);
}

/**
 * A new Free account left "share" ticked on the sign-up screen: send the first snapshot with the short-lived token the email code
 * returned. Never throws, because a failed share must not stop an owner getting into their club. Returns whether it was sent; when it
 * wasn't, nothing is remembered, so Settings shows Off and the owner can turn it on there.
 */
export async function shareAtSignUp(token: string, source: ShareData, area: string, now = Date.now(), wire: ShareWire = {}): Promise<boolean> {
  const base = serverBase(wire);
  if (!base) return false;
  try { await put(base, token, snapshot(source, area, now), wire.fetcher ?? fetch); } catch { return false; }
  remember(true, wire.store);
  return true;
}
