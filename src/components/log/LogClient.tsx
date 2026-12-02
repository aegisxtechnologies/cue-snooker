'use client';
import { useRouter } from 'next/navigation';
import View from '@/components/club/LogView';
export type { LogEntry, TableEntry } from '@/components/club/LogView';
import type { LogEntry, TableEntry } from '@/components/club/LogView';
export default function LogClient(props: { initialTables: TableEntry[]; initialLogs: LogEntry[] }) {
  const router = useRouter();
  return <View {...props} onNavigate={path => router.push(path)} onRefresh={async () => {
    const response = await fetch('/api/revalidate', { method: 'POST' });
    if (!response.ok) throw new Error('Refresh failed');
    router.refresh();
  }} />;
}
