'use client';

import { useRouter } from 'next/navigation';
import View from '@/components/club/DashboardView';
import { useBooks } from '@/components/books/useBooks';
import { webLogRows } from '@/core/web-club-view';
import type { State } from '@/core/club-sync';

/** The Dashboard of a Free club kept in this browser: the same screen, fed from the browser's copy instead of the server. */
export default function LocalDashboard() {
  const router = useRouter();
  const { books, state, reload } = useBooks();
  if (state === 'error') return <div className="bg-primary rounded-lg border border-border p-8 text-center text-[13px] text-textSecondary" role="alert">Could not load your club. <button className="underline" onClick={() => void reload()}>Try again</button></div>;
  if (!books) return <div className="text-[13px] text-textSecondary p-4" role="status">Loading your club…</div>;
  const logs = webLogRows({ logs: books.logs, ledger: books.ledger } as State);
  return <View initialTables={books.tables} initialLogs={logs} onNavigate={path => router.push(path)} onRefresh={reload} />;
}
