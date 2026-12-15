'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { KIND_COLOUR, KIND_LABEL, type Pin } from '@/core/admin-areas';
import ClubMap from './ClubMap';

interface Choice { key: string; name: string; city: string; located: boolean }

/** The map plus the form that places a club: pick a club, then click the map or type the position. */
export default function MapWorkspace({ pins, choices }: { pins: Pin[]; choices: Choice[] }) {
  const router = useRouter();
  const [club, setClub] = useState('');
  const [lat, setLat] = useState('');
  const [lng, setLng] = useState('');
  const [area, setArea] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true); setError(''); setSaved('');
    try {
      const response = await fetch('/api/admin/locations', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ clubKey: club, lat: lat.trim() === '' ? NaN : Number(lat), lng: lng.trim() === '' ? NaN : Number(lng), area }) });
      const result = (await response.json().catch(() => null)) as { error?: string; message?: string } | null;
      if (!response.ok) throw new Error(result?.error ?? 'The position was not saved.');
      setSaved(result?.message ?? 'Saved.'); setLat(''); setLng(''); setArea(''); router.refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'The position was not saved.'); } finally { setBusy(false); }
  };

  return <>
    <ClubMap pins={pins} onPick={(a, b) => { if (club) { setLat(a.toFixed(6)); setLng(b.toFixed(6)); } }}/>
    <ul className="admin-legend" aria-label="Pin colours">{(Object.keys(KIND_LABEL) as (keyof typeof KIND_LABEL)[]).map(kind => <li key={kind}><i style={{ background: KIND_COLOUR[kind] }} aria-hidden="true"/>{KIND_LABEL[kind]}</li>)}
      <li><i className="is-approx" aria-hidden="true"/>Dashed: city centre, not exact</li></ul>
    <form className="admin-form admin-locate" onSubmit={save} noValidate>
      <h3>Place a club</h3>
      <label>Club<select value={club} onChange={event => { setClub(event.target.value); setSaved(''); }} required>
        <option value="">Choose a club</option>{choices.map(choice => <option key={choice.key} value={choice.key}>{choice.name}{choice.city ? ' · ' + choice.city : ''}{choice.located ? ' (placed)' : ''}</option>)}</select></label>
      <div className="admin-pair">
        <label>Latitude<input type="text" inputMode="decimal" placeholder="33.5651" value={lat} onChange={event => setLat(event.target.value)} required/></label>
        <label>Longitude<input type="text" inputMode="decimal" placeholder="73.0169" value={lng} onChange={event => setLng(event.target.value)} required/></label>
      </div>
      <label>Area<input type="text" maxLength={60} placeholder="For example Saddar" value={area} onChange={event => setArea(event.target.value)}/></label>
      <p className="owner-muted admin-hint">Choose a club, then click the map to fill in the position.</p>
      {error && <p role="alert" className="admin-error">{error}</p>}
      {saved && <p role="status" className="admin-preview">{saved}</p>}
      <button type="submit" className="owner-button owner-primary" disabled={busy || !club || !lat.trim() || !lng.trim()}>{busy ? 'Saving…' : 'Save position'}</button>
    </form>
  </>;
}
