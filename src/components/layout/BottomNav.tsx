'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { IconChartBar, IconHome, IconLayoutGrid, IconList, IconSettings } from '@tabler/icons-react';

const ITEMS = [
  { name: 'Dashboard', path: '/dashboard', icon: IconHome },
  { name: 'Tables', path: '/tables', icon: IconLayoutGrid },
  { name: 'History', path: '/log', icon: IconList },
  { name: 'Reports', path: '/reports', icon: IconChartBar },
  { name: 'Settings', path: '/settings', icon: IconSettings },
];

/** The phone app's bottom tab bar. Narrow screens only; from 768px the sidebar is used instead. */
export default function BottomNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Club navigation" className="cue-nav">
      {ITEMS.map(item => (
        <Link key={item.path} href={item.path} aria-current={pathname === item.path ? 'page' : undefined}>
          <span className="nav-pill"><item.icon size={22} stroke={1.7} /></span>
          <span>{item.name}</span>
        </Link>
      ))}
    </nav>
  );
}
