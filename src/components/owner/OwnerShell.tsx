'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { IconBuilding, IconChartBar, IconClipboardList, IconCreditCard, IconDeviceMobile, IconUsers } from '@tabler/icons-react';
import type { ReactNode } from 'react';

const links = [
  { label: 'Overview', path: '/overview', Icon: IconChartBar },
  { label: 'Reports', path: '/overview/reports', Icon: IconClipboardList },
  { label: 'Clubs', path: '/overview/clubs', Icon: IconBuilding },
  { label: 'Staff', path: '/overview/staff', Icon: IconUsers },
  { label: 'Devices', path: '/overview/devices', Icon: IconDeviceMobile },
  { label: 'Billing', path: '/overview/billing', Icon: IconCreditCard },
];

export default function OwnerShell({ email, plan, children }: { email: string; plan: string; children: ReactNode }) {
  const path = usePathname();
  return <div className="owner-shell">
    <a className="owner-skip" href="#owner-main">Skip to content</a>
    <aside className="owner-sidebar">
      <Link href="/overview" className="owner-brand"><span aria-hidden="true"/>CueCloud</Link>
      <nav aria-label="Owner workspace">{links.map(({ label, path: href, Icon }) => <Link key={href} href={href}
        aria-current={path === href ? 'page' : undefined}>
        <Icon size={20} stroke={1.7} aria-hidden="true"/>{label}
      </Link>)}</nav>
      <div className="owner-account"><span className="owner-avatar" aria-hidden="true">{email.slice(0, 2).toUpperCase() || 'CC'}</span>
        <div><strong title={email}>{email || 'Club owner'}</strong><small>{plan}</small></div>
      </div>
    </aside>
    <main id="owner-main" className="owner-main">{children}</main>
  </div>;
}
