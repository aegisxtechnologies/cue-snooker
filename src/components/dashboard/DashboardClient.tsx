'use client';
import { useRouter } from 'next/navigation';
import View from '@/components/club/DashboardView';
export type { LogEntry, TableEntry } from '@/components/club/DashboardView';
import type { LogEntry, TableEntry } from '@/components/club/DashboardView';
export default function DashboardClient(props: { initialTables: TableEntry[]; initialLogs: LogEntry[] }) {
  const router = useRouter();
  return <View {...props} onNavigate={path => router.push(path)} onRefresh={async () => {
    const response = await fetch('/api/revalidate', { method: 'POST' });
    if (!response.ok) throw new Error('Refresh failed');
    router.refresh();
  }} />;
}
