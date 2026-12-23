'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { whenLabel } from '@/core/admin-settings';
import { parseVersion } from '@/core/admin-health';

interface Item { id: string; message: string; audience: string; city: string; createdAt: string; active: boolean }

/** The version floor and the announcement composer. Both write through the console API and the audit log. */
export default function HealthControls({ minVersion, announcements, cities, now }: { minVersion: string; announcements: Item[]; cities: string[]; now: number }) {
  const router = useRouter();
  const [floor, setFloor] = useState(minVersion);
  const [confirming, setConfirming] = useState(false);
  const [message, setMessage] = useState('');
  const [audience, setAudience] = useState<'all' | 'pro' | 'city'>('all');
  const [city, setCity] = useState(cities[0] ?? '');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [note, setNote] = useState('');

  const send = async (key: string, url: string, method: string, body: unknown, done: string, after?: () => void) => {
    setBusy(key); setError(''); setNote('');
    try {
      const response = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const result = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) throw new Error(result?.error ?? 'That did not save.');
      setNote(done); after?.(); router.refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'That did not save.'); } finally { setBusy(''); }
  };

  // The same rule the server applies: empty clears the limit, otherwise a version such as 1.4.0.
  const wanted = floor.trim().replace(/^v/i, '');
  const floorProblem = wanted !== '' && !parseVersion(wanted) ? 'Enter a version like 1.4.0, or leave it empty for no limit.' : null;
  const saveFloor = () => send('floor', '/api/admin/health/min-version', 'PUT', { version: wanted }, wanted ? 'Clubs older than ' + wanted + ' will see an update screen.' : 'No oldest version is set.', () => setConfirming(false));

  return <>
    {(error || note) && <p role={error ? 'alert' : 'status'} className={error ? 'admin-error' : 'admin-preview'}>{error || note}</p>}
    <section className="owner-card admin-form" aria-labelledby="hc-floor"><div className="owner-card-heading"><h2 id="hc-floor">Force update</h2></div>
      <form className="admin-inline-form" noValidate onSubmit={event => {
        event.preventDefault();
        if (floorProblem || wanted === minVersion) return;
        // Clearing the limit is safe. Setting one locks out every older app, so ask first.
        if (wanted && !confirming) { setConfirming(true); return; }
        void saveFloor();
      }}>
        <label>Block versions older than<input type="text" inputMode="decimal" placeholder="1.3.2" value={floor} onChange={event => { setFloor(event.target.value); setConfirming(false); }}
          aria-invalid={!!floorProblem} aria-describedby={floorProblem ? 'hc-floor-error hc-floor-hint' : 'hc-floor-hint'}/></label>
        <button type="submit" className="owner-button" disabled={!!busy || wanted === minVersion || !!floorProblem}>{busy === 'floor' ? 'Saving…' : 'Save'}</button>
      </form>
      {floorProblem && <p id="hc-floor-error" className="admin-field-error admin-pad" role="alert">{floorProblem}</p>}
      {confirming && !floorProblem && <div className="admin-banner admin-confirm" role="alertdialog" aria-labelledby="hc-confirm-text">
        <p id="hc-confirm-text">Every club on an app older than <strong>{wanted}</strong> will see an update screen and cannot use the app until it updates. Block them?</p>
        <div className="owner-actions">
          <button type="button" className="owner-button owner-primary" disabled={!!busy} onClick={() => void saveFloor()}>{busy === 'floor' ? 'Saving…' : 'Yes, block older versions'}</button>
          <button type="button" className="owner-button" disabled={!!busy} onClick={() => setConfirming(false)}>Cancel</button>
        </div></div>}
      <p id="hc-floor-hint" className="owner-muted admin-pad">Clubs on older versions see an update screen. Use this only for serious bugs. Leave it empty for no limit.</p>
    </section>
    <section className="owner-card admin-form" aria-labelledby="hc-ann"><div className="owner-card-heading"><h2 id="hc-ann">Announcement to clubs</h2></div>
      <form className="admin-stack-form" onSubmit={event => { event.preventDefault(); void send('ann', '/api/admin/health/announcements', 'POST', { message, audience, city: audience === 'city' ? city : '' }, 'Announcement sent. Clubs see it the next time the app opens.', () => setMessage('')); }}>
        <label>Message<textarea rows={3} maxLength={280} value={message} onChange={event => setMessage(event.target.value)} placeholder="Update to 1.4.0 before Friday for faster sync." required/>
          <small className="owner-muted">{message.length}/280</small></label>
        <fieldset className="admin-audience"><legend>Who gets it</legend>
          {(['all', 'pro', 'city'] as const).map(value => <label key={value} className={audience === value ? 'is-on' : undefined}><input type="radio" name="audience" checked={audience === value} onChange={() => setAudience(value)}/>{value === 'all' ? 'All clubs' : value === 'pro' ? 'Pro only' : 'One city'}</label>)}</fieldset>
        {audience === 'city' && <label>City<input type="text" list="hc-cities" maxLength={60} value={city} onChange={event => setCity(event.target.value)} required/><datalist id="hc-cities">{cities.map(name => <option key={name} value={name}/>)}</datalist></label>}
        <button type="submit" className="owner-button owner-primary" disabled={!!busy || !message.trim()}>{busy === 'ann' ? 'Sending…' : 'Send announcement'}</button>
      </form>
      {announcements.length > 0 && <ul className="admin-attention">{announcements.map(item => <li key={item.id}>
        <span><strong>{item.message}</strong><small>{item.audience === 'all' ? 'All clubs' : item.audience === 'pro' ? 'Pro only' : item.city} · {whenLabel(item.createdAt, now)} · {item.active ? 'Running' : 'Ended'}</small></span>
        {item.active && <button type="button" className="owner-button" disabled={!!busy} onClick={() => void send('end-' + item.id, '/api/admin/health/announcements', 'PUT', { id: item.id }, 'Announcement ended.')}>End</button>}</li>)}</ul>}
    </section>
  </>;
}
