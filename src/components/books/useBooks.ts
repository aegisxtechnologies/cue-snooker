'use client';

import { useCallback, useEffect, useState } from 'react';
import type { WebBooks } from '@/core/web-books';
import { clubFetch } from '@/lib/browser-club';

export type BooksState = 'loading' | 'ready' | 'paused' | 'error';

/** The club's bills and ledger, loaded from the server. `reload` fetches them again (after a change, or on Refresh). */
export function useBooks() {
  const [books, setBooks] = useState<WebBooks | null>(null);
  const [state, setState] = useState<BooksState>('loading');

  const reload = useCallback(async () => {
    try {
      const response = await clubFetch('/api/club/books', { cache: 'no-store' });
      if (response.status === 401) { window.location.href = '/login'; return; }
      if (response.status === 402) { setState('paused'); return; }
      if (!response.ok) throw new Error('Could not load the club books');
      setBooks(await response.json() as WebBooks);
      setState('ready');
    } catch {
      // A failed refresh keeps showing what is already on screen.
      setState(current => current === 'ready' ? current : 'error');
    }
  }, []);

  useEffect(() => { void reload(); }, [reload]);
  return { books, state, reload };
}
