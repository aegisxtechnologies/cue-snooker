'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { proApi, ProClientError } from '@/lib/pro-client';
import Sheet from '@/components/books/Sheet';

interface Device { id: string; name: string; model: string; appVersion: string; addedAt: string; lastSeenAt: string | null; online: boolean; signedInAs: string | null }
const when = (iso: string) => new Date(iso).toLocaleString('en-PK', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const message = (cause: unknown) => cause instanceof Error && cause.message ? cause.message : 'Something went wrong. Try again.';

/** The phones and tablets signed in to this club, as on the phone: rename one, or sign it out. Nothing is deleted from the club. */
export default function DevicesScreen() {
  const [devices, setDevices] = useState<Device[] | null>(null);
  const [limit, setLimit] = useState(0);
  const [paused, setPaused] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [renaming, setRenaming] = useState<Device | null>(null);
  const [signingOut, setSigningOut] = useState<Device | null>(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');

  const load = useCallback(async () => {
    try {
      const result = await proApi<{ devices: Device[]; limit: number }>('/api/pro/devices');
      setDevices(result.devices); setLimit(result.limit); setLoadError(''); setPaused(false);
    } catch (cause) {
      if (cause instanceof ProClientError && cause.code === 'PRO_REQUIRED') { setPaused(true); setDevices([]); return; }
      setLoadError(message(cause));
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const run = async (task: () => Promise<void>, done: string) => {
    setBusy(true); setError('');
    try { await task(); setRenaming(null); setSigningOut(null); await load(); setNote(done); window.setTimeout(() => setNote(''), 5000); }
    catch (cause) { setError(message(cause)); }
    setBusy(false);
  };

  if (loadError) return <div className="bg-primary rounded-lg border border-border p-8 text-center text-[13px] text-textSecondary" role="alert">{loadError} <button className="underline" onClick={() => void load()}>Try again</button></div>;
  if (!devices) return <div className="text-[13px] text-textSecondary p-4" role="status">Loading your devices…</div>;
  if (paused) return <div className="bg-primary rounded-lg border border-border p-8 text-center text-[13px] text-textSecondary" role="status">Devices are part of CueCloud Pro. Renew Pro from the phone app to manage them here.</div>;

  return (
    <div className="flex flex-col gap-3 max-w-[640px]">
      {/* Phones have no sidebar, so give a way back to Settings, where this page is opened from. */}
      <Link href="/settings" className="md:hidden text-[13px] text-textSecondary hover:text-textPrimary self-start">‹ Settings</Link>
      <div className="flex items-center justify-between gap-3 min-h-[48px]">
        <h1 className="text-[22px] font-bold tracking-tight">Devices</h1>
        <span className="text-[12px] text-textSecondary">{devices.length}{limit ? ` of ${limit}` : ''} signed in</span>
      </div>
      {devices.length === 0 && <div className="text-[13px] text-textSecondary">No phones are signed in to this club yet.</div>}
      {devices.map(device => (
        <div key={device.id} className="bg-primary border border-border rounded-2xl p-3.5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[15px] font-semibold truncate">{device.name}</div>
              <div className="text-[12px] text-textSecondary truncate">{[device.model, device.appVersion && 'v' + device.appVersion].filter(Boolean).join(' · ')}</div>
            </div>
            <span className={`text-[12px] font-semibold whitespace-nowrap ${device.online ? 'text-green' : 'text-textSecondary'}`}>● {device.online ? 'Online' : 'Offline'}</span>
          </div>
          <div className="text-[12px] text-textSecondary mt-2">
            {device.signedInAs ? `Signed in as ${device.signedInAs}` : 'Nobody signed in'} · {device.lastSeenAt ? `last seen ${when(device.lastSeenAt)}` : 'never seen'}
          </div>
          <div className="flex gap-2 mt-3">
            <button onClick={() => { setRenaming(device); setName(device.name); setError(''); }} className="h-9 px-3 rounded-md border border-border text-[13px] hover:bg-secondary">Rename</button>
            <button onClick={() => { setSigningOut(device); setError(''); }} className="h-9 px-3 rounded-md border border-border text-[13px] text-red hover:bg-secondary">Sign out</button>
          </div>
        </div>
      ))}
      <section className="bg-primary border border-border rounded-2xl p-3.5" aria-labelledby="add-phone-title">
        <h2 id="add-phone-title" className="text-[14px] font-semibold mb-1">Add another phone</h2>
        <p className="text-[12px] text-textSecondary mb-2.5">Use the same club on a second phone or a tablet{limit ? ` (up to ${limit} devices)` : ''}.</p>
        <ol className="flex flex-col gap-2 text-[13px]">
          {[
            ['Install CueCloud', 'Open the app on the other device.'],
            ['Sign in as the owner', 'Use the same email and password you use here.'],
            ['Connect it', 'In the app, open Settings, then Devices and sync, name the device and connect it.'],
          ].map(([title, text], index) => (
            <li key={title} className="flex gap-3"><span className="shrink-0 w-6 h-6 rounded-full border border-border text-[12px] flex items-center justify-center text-textSecondary" aria-hidden>{index + 1}</span><span><b className="font-medium">{title}.</b> <span className="text-textSecondary">{text}</span></span></li>
          ))}
        </ol>
      </section>
      {note && <div role="status" className="fixed bottom-24 md:bottom-6 left-1/2 -translate-x-1/2 z-[110] bg-secondary border border-border rounded-lg px-4 py-2.5 text-[13px] shadow-lg">{note}</div>}

      {renaming && (
        <Sheet label="Rename device" onClose={busy ? () => {} : () => setRenaming(null)}>
          <div className="text-[18px] font-bold mb-3">Rename device</div>
          <label className="sr-only" htmlFor="device-name">Device name</label>
          <input id="device-name" value={name} maxLength={60} onChange={event => setName(event.target.value)} className="w-full h-11 px-3 rounded-md border border-border bg-secondary text-[14px] outline-none focus:border-green mb-3" />
          {error && <p role="alert" className="mb-3 rounded-md bg-red/10 text-red text-[13px] px-3 py-2">{error}</p>}
          <button disabled={busy || !name.trim()} onClick={() => void run(() => proApi('/api/pro/devices/' + encodeURIComponent(renaming.id), 'PATCH', { name }).then(() => undefined), 'Device renamed')} className="w-full h-11 rounded-md bg-green text-onAccent text-[14px] font-semibold disabled:opacity-50 mb-2">{busy ? 'Saving…' : 'Save name'}</button>
          <button disabled={busy} onClick={() => setRenaming(null)} className="w-full h-10 rounded-md border border-border text-[13px] text-textSecondary hover:bg-secondary">Cancel</button>
        </Sheet>
      )}
      {signingOut && (
        <Sheet label="Sign out device" onClose={busy ? () => {} : () => setSigningOut(null)}>
          <div className="text-[18px] font-bold mb-1">Sign out {signingOut.name}?</div>
          <p className="text-[13px] text-textSecondary mb-4">It stops syncing and everyone on it is signed out. Nothing is deleted from the club, and the data stays on that phone.</p>
          {error && <p role="alert" className="mb-3 rounded-md bg-red/10 text-red text-[13px] px-3 py-2">{error}</p>}
          <button disabled={busy} onClick={() => void run(() => proApi('/api/pro/devices/' + encodeURIComponent(signingOut.id), 'DELETE').then(() => undefined), 'Device signed out')} className="w-full h-11 rounded-md bg-red text-onInk text-[14px] font-semibold disabled:opacity-50 mb-2">{busy ? 'Signing out…' : 'Sign out device'}</button>
          <button disabled={busy} onClick={() => setSigningOut(null)} className="w-full h-10 rounded-md border border-border text-[13px] text-textSecondary hover:bg-secondary">Cancel</button>
        </Sheet>
      )}
    </div>
  );
}
