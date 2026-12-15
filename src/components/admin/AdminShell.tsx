'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  IconActivity, IconBell, IconBrandWhatsapp, IconBuildingStore, IconCash, IconChartBar, IconDeviceMobile, IconFilter, IconHeadset, IconHistory, IconLogout, IconMap2, IconSettings, IconTag, IconTarget, IconUserCog, IconUserPlus,
} from '@tabler/icons-react';
import type { ReactNode } from 'react';
import { createSupabaseBrowserClient } from '@/lib/supabase-browser';
import { isActiveNav, isConsolePath } from '@/core/admin-nav';

const console_ = [
  { label: 'Overview', path: '/admin', Icon: IconChartBar },
  { label: 'Clubs', path: '/admin/clubs', Icon: IconBuildingStore },
  { label: 'Map', path: '/admin/map', Icon: IconMap2 },
  { label: 'Areas', path: '/admin/areas', Icon: IconTarget },
  { label: 'Plans and pricing', path: '/admin/plans', Icon: IconTag },
  { label: 'Revenue', path: '/admin/revenue', Icon: IconCash },
  { label: 'Support', path: '/admin/support', Icon: IconHeadset },
  { label: 'App health', path: '/admin/health', Icon: IconActivity },
  { label: 'Growth', path: '/admin/growth', Icon: IconFilter },
  { label: 'Settings', path: '/admin/settings', Icon: IconSettings },
];
const tools = [
  { label: 'Manage accounts', path: '/admin/clubs/manage', Icon: IconUserCog },
  { label: 'Onboard a club', path: '/admin/onboard', Icon: IconUserPlus },
  { label: 'WhatsApp logs', path: '/admin/whatsapp', Icon: IconBrandWhatsapp },
  { label: 'Usage analytics', path: '/admin/analytics', Icon: IconChartBar },
  { label: 'Devices and stats', path: '/admin/devices', Icon: IconDeviceMobile },
  { label: 'Broadcasts', path: '/admin/announcements', Icon: IconBell },
  { label: 'Audit log', path: '/admin/audit', Icon: IconHistory },
];

export default function AdminShell({ email, children }: { email: string; children: ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const rebuilt = isConsolePath(path);
  const link = ({ label, path: href, Icon }: typeof tools[number]) => <Link key={href} href={href} aria-current={isActiveNav(href, path) ? 'page' : undefined}>
    <Icon size={20} stroke={1.7} aria-hidden="true"/>{label}
  </Link>;
  const signOut = async () => { await createSupabaseBrowserClient().auth.signOut(); router.push('/login'); };
  return <div className="owner-shell">
    <a className="owner-skip" href="#owner-main">Skip to content</a>
    <aside className="owner-sidebar">
      <Link href="/admin" className="owner-brand"><span aria-hidden="true"/>CueCloud</Link>
      <p className="admin-role">PLATFORM OWNER</p>
      <nav aria-label="Owner console">{console_.map(link)}</nav>
      <p className="admin-group">Existing tools</p>
      <nav aria-label="Existing tools" className="admin-tools">{tools.map(link)}</nav>
      <div className="owner-account"><span className="owner-avatar" aria-hidden="true">{email.slice(0, 2).toUpperCase() || 'SA'}</span>
        <div><strong title={email}>{email || 'Super admin'}</strong><small>Super admin</small></div>
        <button type="button" className="admin-signout" onClick={signOut} aria-label="Sign out"><IconLogout size={18} aria-hidden="true"/></button>
      </div>
    </aside>
    <main id="owner-main" className={rebuilt ? 'owner-main' : 'owner-main admin-legacy-host'}>
      {rebuilt ? children : <div className="admin-legacy">{children}</div>}
    </main>
  </div>;
}
