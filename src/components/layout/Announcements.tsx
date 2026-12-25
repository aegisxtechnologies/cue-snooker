'use client';

import { useEffect, useState } from 'react';

interface Notice { id: string; message: string }
const SEEN_KEY = 'cue.web.seenAnnouncements';

const readSeen = (): string[] => {
  try { const value = JSON.parse(localStorage.getItem(SEEN_KEY) ?? '[]'); return Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : []; }
  catch { return []; }
};

/**
 * Messages CueCloud writes for clubs (the same ones the phone app shows at the top). Fetched from the public config
 * route; a failed fetch shows nothing. Dismissing one remembers it in this browser only.
 */
export default function Announcements({ pro, city }: { pro: boolean; city: string }) {
  const [notices, setNotices] = useState<Notice[]>([]);

  useEffect(() => {
    let live = true;
    const query = new URLSearchParams({ version: 'web', pro: pro ? '1' : '0', city: city.slice(0, 60) });
    fetch('/api/app/config?' + query, { cache: 'no-store' })
      .then(response => (response.ok ? response.json() : null))
      .then((json: { announcements?: unknown } | null) => {
        if (!live || !json || !Array.isArray(json.announcements)) return;
        const seen = readSeen();
        setNotices(json.announcements.flatMap((row): Notice[] => (
          row && typeof row.id === 'string' && typeof row.message === 'string' && !seen.includes(row.id) ? [{ id: row.id, message: row.message.slice(0, 280) }] : []
        )));
      })
      .catch(() => { /* a message is a convenience: nothing to show when it cannot be fetched */ });
    return () => { live = false; };
  }, [pro, city]);

  const first = notices[0];
  if (!first) return null;
  const dismiss = () => {
    try { localStorage.setItem(SEEN_KEY, JSON.stringify([...readSeen().filter(id => id !== first.id), first.id].slice(-50))); } catch { /* remembering is a convenience */ }
    setNotices(list => list.slice(1));
  };
  return (
    <div role="status" className="flex items-center justify-between gap-3 px-4 py-2.5 mb-3 rounded-lg border border-border bg-primary text-[13px]">
      <span className="min-w-0 break-words">{first.message}</span>
      <button onClick={dismiss} className="shrink-0 h-8 px-3 rounded-md border border-border text-[12px] hover:bg-secondary">Dismiss</button>
    </div>
  );
}
