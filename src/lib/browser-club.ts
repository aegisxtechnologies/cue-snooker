import { answerLocally, browserDeviceId, makeBackup, readBackup, seedFromServer, type BrowserClub, type ServerCopy } from '@/core/browser-club';

// The browser side of a Free club on the website: it lives in this browser's IndexedDB (kept when the browser is closed, gone if the
// browser's site data is cleared), the way the phone app keeps a Free club on the phone. `clubFetch` stands in for `fetch` on the
// screens: for a Free club it answers the club-data requests from the browser copy; everything else, and a Pro club, goes to the server.

interface Me { userId: string; clubId: string; clubName: string; sync: 'synced' | 'paused' | 'legacy' }

const DB_NAME = 'cuecloud', STORE = 'clubs';
const ME_TTL_MS = 15_000;
let me: { at: number; value: Promise<Me | null> } | null = null;

/** Who is signed in and how their club is kept. Re-checked every few seconds, and forgotten on sign-out, so another person never sees this club. */
export function currentMe(): Promise<Me | null> {
  if (me && Date.now() - me.at < ME_TTL_MS) return me.value;
  const value = fetch('/api/me', { cache: 'no-store' })
    .then(response => (response.ok ? response.json() : null))
    .then(data => (data && typeof data.clubId === 'string' && typeof data.userId === 'string'
      ? { userId: data.userId, clubId: data.clubId, clubName: String(data.clubName ?? ''), sync: data.sync === 'synced' || data.sync === 'paused' ? data.sync : 'legacy' } as Me
      : null))
    .catch(() => null);
  me = { at: Date.now(), value };
  return value;
}
/** Call on sign-out. */
export function forgetSignedIn() { me = null; }

let dbPromise: Promise<IDBDatabase> | null = null;
function openDb(): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') { reject(new Error('This browser cannot save the club. Use a normal (not private) window.')); return; }
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => { if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE, { keyPath: 'clubId' }); };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => { dbPromise = null; reject(new Error('This browser could not open its saved club data.')); };
  });
  return dbPromise;
}

async function readClub(clubId: string): Promise<BrowserClub | undefined> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const request = db.transaction(STORE, 'readonly').objectStore(STORE).get(clubId);
    request.onsuccess = () => resolve(request.result as BrowserClub | undefined);
    request.onerror = () => reject(new Error('This browser could not read its saved club data.'));
  });
}

/**
 * Reads, changes and saves the club in ONE IndexedDB transaction, so two tabs changing it at once cannot lose either change.
 * `change` must not wait on anything (IndexedDB ends a transaction that is left idle).
 */
async function transact<T>(clubId: string, change: (club: BrowserClub | undefined) => { next?: BrowserClub | null; result: T }): Promise<T> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite'), store = tx.objectStore(STORE);
    let result: T;
    const request = store.get(clubId);
    request.onsuccess = () => {
      try {
        const out = change(request.result as BrowserClub | undefined);
        result = out.result;
        if (out.next === null) store.delete(clubId);
        else if (out.next) store.put(out.next);
      } catch (error) { reject(error); tx.abort(); }
    };
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(new Error('This browser could not save the change. Check that it has storage space.'));
  });
}

/** What the website kept on the server for this club before it moved into the browser. Plain fetch: this must reach the server. */
async function serverCopy(): Promise<ServerCopy> {
  const get = async (path: string) => {
    const response = await fetch(path, { cache: 'no-store' });
    if (!response.ok) throw new Error('Could not load your club to save it in this browser. Check the connection and reload.');
    return response.json();
  };
  const [tables, sessions, books] = await Promise.all([get('/api/tables'), get('/api/sessions/active'), get('/api/club/books')]);
  // Timer lengths of a Free club already lived in this browser (the "cuecloud-store" settings).
  let durations: Record<string, number> | undefined;
  try { durations = JSON.parse(localStorage.getItem('cuecloud-store') ?? '{}')?.state?.durations; } catch { /* the usual lengths */ }
  return { tables, sessions, logs: books.logs ?? [], durations };
}

const starting = new Map<string, Promise<void>>();
/** The first time this browser opens a Free club, it copies the club from the server once. After that the browser copy is the club. */
function ensureClub(signedIn: Me): Promise<void> {
  const key = signedIn.clubId;
  let pending = starting.get(key);
  if (!pending) {
    pending = (async () => {
      if (await readClub(key)) return;
      const copy = await serverCopy();
      const deviceId = browserDeviceId(crypto.randomUUID());
      const state = seedFromServer(copy, deviceId);
      await transact(key, existing => existing ? { result: undefined } : { next: { version: 1, clubId: key, deviceId, revision: 0, state, savedAt: new Date().toISOString() }, result: undefined });
      // Ask the browser to keep this data even when it runs low on space. It may say no; the data is still saved.
      try { await navigator.storage?.persist?.(); } catch { /* not supported */ }
    })().finally(() => starting.delete(key));
    starting.set(key, pending);
  }
  return pending;
}

const CLUB_DATA = /^\/api\/(tables(\/live)?|sessions(\/active)?|game-logs|club\/(books|finance|customer|durations))$/;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body ?? null), { status, headers: { 'Content-Type': 'application/json' } });

/** Use instead of `fetch` for the club's own data. A Free club is answered from this browser; a Pro club, and everything else, from the server. */
export async function clubFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const path = input.split('?')[0], method = (init.method ?? 'GET').toUpperCase();
  const erase = path === '/api/club/data' && method === 'DELETE';
  if (!CLUB_DATA.test(path) && !erase) return fetch(input, init);
  const signedIn = await currentMe();
  if (!signedIn || signedIn.sync !== 'legacy') return fetch(input, init);
  if (erase) {
    // The server checks the owner's password (and clears its old copy); only then is the browser's copy deleted.
    const response = await fetch(input, init);
    if (response.ok) await transact(signedIn.clubId, () => ({ next: null, result: undefined }));
    return response;
  }
  try {
    await ensureClub(signedIn);
    let body: Record<string, unknown> | undefined;
    if (typeof init.body === 'string' && init.body) { try { body = JSON.parse(init.body); } catch { return json({ error: 'Invalid request' }, 400); } }
    const request = { method, path, body }, context = { clubName: signedIn.clubName, now: Date.now() };
    const answer = method === 'GET'
      ? await readClub(signedIn.clubId).then(club => (club ? answerLocally(club, request, context) : null))
      : await transact(signedIn.clubId, club => {
        if (!club) throw new Error('This browser’s copy of the club is missing. Reload the page.');
        const out = answerLocally(club, request, context);
        return { next: out?.next, result: out };
      });
    return answer ? json(answer.body, answer.status) : fetch(input, init);
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : 'This browser could not save the club.' }, 503);
  }
}

/** True when the signed-in club is a Free club kept in this browser. */
export async function isBrowserClub(): Promise<boolean> { return (await currentMe())?.sync === 'legacy'; }

/** How much is saved here, for the Settings card. */
export async function browserClubSummary(): Promise<{ bills: number; tables: number; savedAt: string } | null> {
  const signedIn = await currentMe();
  if (!signedIn || signedIn.sync !== 'legacy') return null;
  await ensureClub(signedIn);
  const club = await readClub(signedIn.clubId);
  return club ? { bills: club.state.logs.length, tables: club.state.tables.length, savedAt: club.savedAt } : null;
}

/** A backup file of everything this browser keeps for the club. */
export async function exportBrowserBackup(): Promise<{ name: string; text: string }> {
  const signedIn = await currentMe();
  if (!signedIn || signedIn.sync !== 'legacy') throw new Error('Backups here are for a club kept in this browser.');
  await ensureClub(signedIn);
  const club = await readClub(signedIn.clubId);
  if (!club) throw new Error('Nothing is saved in this browser yet.');
  const day = new Date().toISOString().slice(0, 10);
  return { name: `cuecloud-backup-${day}.json`, text: JSON.stringify(makeBackup(club, signedIn.clubName, Date.now())) };
}

/** Replaces this browser's copy with a backup file of the same club. Returns the reason when the file cannot be used. */
export async function restoreBrowserBackup(text: string): Promise<string | null> {
  const signedIn = await currentMe();
  if (!signedIn || signedIn.sync !== 'legacy') return 'Backups here are for a club kept in this browser.';
  const backup = readBackup(text, signedIn.clubId);
  if ('problem' in backup) return backup.problem;
  await ensureClub(signedIn).catch(() => undefined);
  await transact(signedIn.clubId, club => ({
    next: { version: 1, clubId: signedIn.clubId, deviceId: club?.deviceId ?? browserDeviceId(crypto.randomUUID()), revision: Math.max(club?.revision ?? 0, backup.revision) + 1, state: backup.state, savedAt: new Date().toISOString() },
    result: undefined,
  }));
  return null;
}
