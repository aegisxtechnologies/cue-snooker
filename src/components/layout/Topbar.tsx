'use client';

import { useState, useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { IconBell } from '@tabler/icons-react';

export default function Topbar() {
  const pathname = usePathname();

  const getTitle = () => {
    if (pathname === '/dashboard') return 'Dashboard';
    if (pathname === '/tables') return 'Live tables';
    if (pathname === '/log') return 'Log history';
    if (pathname === '/reports') return 'Reports';
    if (pathname === '/settings') return 'Settings';
    if (pathname === '/support') return 'Help and support';
    if (pathname === '/devices') return 'Devices';
    return '';
  };

  const [dateTimeStr, setDateTimeStr] = useState('');
  const [mounted, setMounted] = useState(false);
  const [sync, setSync] = useState<'synced' | 'paused' | 'legacy'>('legacy');
  const [initials, setInitials] = useState('');

  useEffect(() => {
    fetch('/api/me').then(res => res.json()).then(data => {
      if (data?.sync) setSync(data.sync);
      if (typeof data?.name === 'string') setInitials(data.name.split(' ').filter(Boolean).map((part: string) => part[0]).join('').toUpperCase().slice(0, 2));
    }).catch(() => undefined);
  }, []);

  useEffect(() => {
    setMounted(true);
    const updateDateTime = () => {
      const now = new Date();
      // Format: Friday, 22 May 2026 • 8:39 PM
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
    <div className="hidden md:flex items-center justify-between px-5 py-[13px] bg-primary border-b border-border shrink-0">
      <div className="text-[15px] font-medium">{getTitle()}</div>
      
      <div className="flex items-center gap-3">
        {sync !== 'legacy' && (
          <span data-testid="sync-badge" className={`text-[11px] px-2 py-[2px] rounded-full ${sync === 'synced' ? 'bg-greenLight text-greenDark' : 'bg-redLight text-redDark'}`}>
            {sync === 'synced' ? 'Synced with your phones' : 'Pro paused'}
          </span>
        )}
        <div className="text-[11px] text-textTertiary font-mono">
          {mounted ? dateTimeStr : 'Loading time...'}
        </div>
        <IconBell size={18} className="text-textTertiary cursor-pointer hover:text-textPrimary transition-colors" />
        <div className="w-[30px] h-[30px] rounded-full bg-blueLight flex items-center justify-center text-[11px] font-medium text-blue shrink-0 cursor-pointer">
          {initials}
        </div>
      </div>
    </div>
  );
}
