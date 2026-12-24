'use client';

import { useState, useEffect } from 'react';

export default function Topbar() {
  const [dateTimeStr, setDateTimeStr] = useState('');
  const [mounted, setMounted] = useState(false);
  const [sync, setSync] = useState<'synced' | 'paused' | 'legacy'>('legacy');

  useEffect(() => {
    fetch('/api/me').then(res => res.json()).then(data => {
      if (data?.sync) setSync(data.sync);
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
    // Each page names itself with its own heading, so the bar only carries the sync state and the clock.
    <div className="hidden md:flex items-center justify-end px-5 py-[13px] bg-primary border-b border-border shrink-0">
      <div className="flex items-center gap-3">
        {sync !== 'legacy' && (
          <span data-testid="sync-badge" className={`text-[11px] px-2 py-[2px] rounded-full ${sync === 'synced' ? 'bg-greenLight text-greenDark' : 'bg-redLight text-redDark'}`}>
            {sync === 'synced' ? 'Synced with your phones' : 'Pro paused'}
          </span>
        )}
        <div className="text-[11px] text-textTertiary font-mono">
          {mounted ? dateTimeStr : 'Loading time...'}
        </div>
      </div>
    </div>
  );
}
