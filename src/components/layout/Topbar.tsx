'use client';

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
    return '';
  };

  // Mock current date as per mockup
  const dateStr = 'Friday, 22 May 2026';

  return (
    <div className="flex items-center justify-between px-5 py-[13px] bg-primary border-b border-border shrink-0">
      <div className="text-[15px] font-medium">{getTitle()}</div>
      
      <div className="flex items-center gap-3">
        <div className="text-[11px] text-textTertiary">{dateStr}</div>
        <IconBell size={18} className="text-textTertiary cursor-pointer hover:text-textPrimary transition-colors" />
        <div className="w-[30px] h-[30px] rounded-full bg-blueLight flex items-center justify-center text-[11px] font-medium text-blue shrink-0 cursor-pointer">
          AK
        </div>
      </div>
    </div>
  );
}
