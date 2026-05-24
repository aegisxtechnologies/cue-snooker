'use client';

import { useEffect } from 'react';
import Sidebar from '@/components/layout/Sidebar';
import Topbar from '@/components/layout/Topbar';
import { useTableStore } from '@/stores/useTableStore';

export default function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const tickTime = useTableStore(s => s.tickTime);

  // Global timer tick
  useEffect(() => {
    const iv = setInterval(() => {
      tickTime();
    }, 1000);
    return () => clearInterval(iv);
  }, [tickTime]);

  return (
    <div className="flex h-screen overflow-hidden">
      <Sidebar />
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <Topbar />
        <div className="flex-1 overflow-y-auto p-[18px] px-5">
          {children}
        </div>
      </div>
    </div>
  );
}
