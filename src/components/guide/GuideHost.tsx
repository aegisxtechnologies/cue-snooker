'use client';

import { useCallback, useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { GUIDE_REPLAY_EVENT, GUIDE_STEPS, guideDue, markGuideDone } from '@/core/web-guide';
import AppGuide from './AppGuide';
import { clubFetch } from '@/lib/browser-club';

/**
 * Shows the first-time tour once to a new person on the Tables board, and again whenever Settings asks for it.
 * Closing it in any way records that it was seen, so it never comes back on its own.
 */
export default function GuideHost() {
  const pathname = usePathname();
  const router = useRouter();
  const [who, setWho] = useState<{ id: string } | null>(null);
  const [open, setOpen] = useState(false);

  // Who is signed in, and whether they are new: an owner whose club already has bills is not.
  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const me = await fetch('/api/me').then(r => r.ok ? r.json() : null) as { userId?: string; role?: string } | null;
        if (!me?.userId || !live) return;
        setWho({ id: me.userId });
        // Only look at the club's history when the tour could be shown at all.
        if (!guideDue({ id: me.userId, staff: me.role !== 'owner', hasHistory: false })) return;
        let hasHistory = false;
        if (me.role === 'owner') {
          const books = await clubFetch('/api/club/books', { cache: 'no-store' }).then(r => r.ok ? r.json() : null) as { logs?: unknown[] } | null;
          hasHistory = !!books?.logs?.length;
        }
        if (live && guideDue({ id: me.userId, staff: me.role !== 'owner', hasHistory }) && window.location.pathname === '/tables') setOpen(true);
      } catch { /* no tour is better than a broken page */ }
    })();
    return () => { live = false; };
  }, []);

  // "App guide" in Settings: go to the board and show the tour from the start.
  useEffect(() => {
    const replay = () => { router.push('/tables'); window.setTimeout(() => setOpen(true), 400); };
    window.addEventListener(GUIDE_REPLAY_EVENT, replay);
    return () => window.removeEventListener(GUIDE_REPLAY_EVENT, replay);
  }, [router]);

  const close = useCallback(() => { if (who) markGuideDone(who.id); setOpen(false); }, [who]);

  if (!open || pathname !== '/tables') return null;
  return <AppGuide steps={GUIDE_STEPS} onClose={close} />;
}
