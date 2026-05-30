'use client';

import { useState, useEffect } from 'react';
import AdminSidebar from '@/components/layout/AdminSidebar';

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [dateTimeStr, setDateTimeStr] = useState('');
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    const updateDateTime = () => {
      const now = new Date();
      const weekday = now.toLocaleDateString('en-US', { weekday: 'long' });
      const day = now.toLocaleDateString('en-US', { day: 'numeric' });
      const month = now.toLocaleDateString('en-US', { month: 'short' });
      const year = now.toLocaleDateString('en-US', { year: 'numeric' });
      const time = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true });
      
      setDateTimeStr(`${weekday}, ${day} ${month} ${year} • ${time}`);
    };

    updateDateTime();
    const interval = setInterval(updateDateTime, 1000);
    return () => clearInterval(interval);
  }, []);

  return (
    <div className="flex h-screen overflow-hidden bg-page">
      <AdminSidebar />
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Admin Header */}
        <header className="h-[57px] bg-primary border-b border-border flex items-center justify-between px-6 shrink-0">
          <div>
            <span className="text-xs font-mono font-bold tracking-widest text-textTertiary uppercase">System Console</span>
          </div>
          <div className="flex items-center gap-4">
            <span className="text-[11px] text-textTertiary font-mono">
              {mounted ? dateTimeStr : 'Loading time...'}
            </span>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-greenLight text-green">
              <span className="w-1.5 h-1.5 rounded-full bg-green animate-pulse" />
              Live System
            </span>
          </div>
        </header>
        
        {/* Admin Content Area */}
        <div className="flex-1 overflow-y-auto p-6">
          {children}
        </div>
      </div>
    </div>
  );
}
