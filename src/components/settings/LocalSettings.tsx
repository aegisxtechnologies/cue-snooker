'use client';

import { useCallback, useEffect, useState } from 'react';
import { clubFetch } from '@/lib/browser-club';
import SettingsClient, { type DbTable } from './SettingsClient';

/** Settings of a Free club kept in this browser: tables, rates and timer lengths come from the browser's copy and are saved back to it. */
export default function LocalSettings(props: { clubName: string; clubCity: string; isOwner: boolean }) {
  const [data, setData] = useState<{ tables: DbTable[]; durations: Record<string, number> } | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    setError('');
    try {
      const response = await clubFetch('/api/tables/live');
      const json = await response.json().catch(() => ({})) as { tables?: DbTable[]; durations?: Record<string, number>; error?: string };
      if (!response.ok || !json.tables || !json.durations) throw new Error(json.error || 'Could not load your club.');
      setData({ tables: json.tables.map(t => ({ id: t.id, name: t.name, rates: t.rates })), durations: json.durations });
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not load your club.'); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  if (error) return <div className="bg-primary rounded-lg border border-border p-8 text-center text-[13px] text-textSecondary" role="alert">{error} <button className="underline" onClick={() => void load()}>Try again</button></div>;
  if (!data) return <div className="text-[13px] text-textSecondary p-4" role="status">Loading your settings…</div>;
  return <SettingsClient {...props} initialTables={data.tables} syncedDurations={data.durations} browserClub />;
}
