'use client';
import { useRouter } from 'next/navigation';
import View from '@/components/club/ReportsView';
export type { LogEntry, TableEntry } from '@/components/club/ReportsView';
import type { LogEntry, TableEntry } from '@/components/club/ReportsView';
export default function ReportsClient(props: { initialTables: TableEntry[]; initialLogs: LogEntry[] }) {
  const router = useRouter();
  return <View {...props} onNavigate={path => router.push(path)} onRefresh={async () => {
    const response = await fetch('/api/revalidate', { method: 'POST' });
    if (!response.ok) throw new Error('Refresh failed');
    router.refresh();
  }} />;
}
