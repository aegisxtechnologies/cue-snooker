'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { createSupabaseBrowserClient } from '@/lib/supabase-browser';
import { Brand } from '@/components/BrandMark';
import {
  IconBrandWhatsapp,
  IconBuildingStore,
  IconCash,
  IconCloudUpload,
  IconCreditCard,
  IconDeviceMobile,
  IconHeadset,
  IconHome,
  IconLayoutGrid,
  IconList,
  IconChartBar,
  IconHistory,
  IconSettings,
  IconLogout,
  IconReceipt2,
  IconRefreshAlert,
  IconSparkles,
  IconUsers,
} from '@tabler/icons-react';

export default function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const supabase = createSupabaseBrowserClient();
  
  const [profile, setProfile] = useState<{ name: string; role: string; clubName: string; sync?: 'synced' | 'paused' | 'legacy' } | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);

  useEffect(() => {
    fetch('/api/me')
      .then(res => res.json())
      .then(data => {
        if (!data.error) {
          setProfile(data);
          setIsAdmin(!!data.isSuperAdmin);
        }
      })
      .catch(err => console.error('Error fetching sidebar profile:', err));
  }, []);

  const handleLogout = async () => {
    await supabase.auth.signOut();
    router.push('/login');
  };

  const owner = profile?.role === 'owner';
  // The Pro pages work on the club the phones sync, so they appear once this club is connected to the phones (Pro running or paused).
  const connected = owner && (profile?.sync === 'synced' || profile?.sync === 'paused');
  const allItems: { name: string; path: string; icon: typeof IconHome; section?: string; pro?: boolean }[] = [
    { name: 'Dashboard', path: '/dashboard', icon: IconHome, section: 'Main' },
    { name: 'Tables', path: '/tables', icon: IconLayoutGrid },
    { name: 'History', path: '/log', icon: IconList, section: 'Records' },
    { name: 'Reports', path: '/reports', icon: IconChartBar },
    // Unpaid bills by customer: a Pro club shared with the phones.
    ...(profile?.sync === 'synced' ? [{ name: 'Dues', path: '/dues', icon: IconCash }] : []),
    { name: 'Settings', path: '/settings', icon: IconSettings, section: 'Club' },
    ...(owner ? [{ name: 'Help and support', path: '/support', icon: IconHeadset }] : []),
    ...(connected ? [
      { name: 'Clubs', path: '/clubs', icon: IconBuildingStore, section: 'Pro' },
      { name: 'Staff', path: '/staff', icon: IconUsers },
      { name: 'Shift report', path: '/shifts', icon: IconReceipt2 },
      { name: 'Devices', path: '/devices', icon: IconDeviceMobile },
      { name: 'Sync conflicts', path: '/conflicts', icon: IconRefreshAlert },
      { name: 'Activity', path: '/activity', icon: IconHistory },
      { name: 'Cloud backup', path: '/backups', icon: IconCloudUpload },
      { name: 'WhatsApp summary', path: '/summary', icon: IconBrandWhatsapp },
    ] : []),
    // Free owners start Pro from Plan and billing, so it is there for every owner.
    ...(owner ? [
      { name: 'Plan and billing', path: '/billing', icon: IconCreditCard, ...(connected ? {} : { section: 'Pro' }) },
      { name: 'Pro workspace', path: '/overview', icon: IconSparkles, pro: true },
    ] : []),
  ];
  // The website is part of Pro: a Free club (or a website staff login) only gets Help and support and Plan and billing.
  const navItems = profile?.sync === 'legacy'
    ? allItems.filter(item => item.path === '/support' || item.path === '/billing').map(item => ({ ...item, section: item.path === '/support' ? 'Account' : undefined }))
    : allItems;

  return (
    <div className="hidden md:flex w-[200px] shrink-0 bg-primary border-r border-border flex-col h-screen">
      <Link href="/dashboard" className="block p-4 border-b border-border" aria-label="CueCloud dashboard">
        <Brand sub={profile ? profile.clubName : 'Loading...'}/>
      </Link>

      <div className="flex-1 overflow-y-auto py-2">
        {navItems.map((item) => {
          const isActive = pathname === item.path;
          return (
            <div key={item.path}>
              {item.section && (
                <div className="text-[10px] font-medium tracking-[.07em] uppercase text-textTertiary px-4 pt-3 pb-[3px]">
                  {item.section}
                </div>
              )}
              <Link 
                href={item.path}
                className={`flex items-center gap-[9px] px-4 py-2 text-[13px] cursor-pointer transition-colors duration-150 select-none ${
                  isActive 
                    ? 'bg-secondary text-textPrimary font-medium' 
                    : 'text-textSecondary hover:bg-secondary hover:text-textPrimary'
                }`}
              >
                <item.icon size={16} stroke={isActive ? 2 : 1.5} />
                {item.name}
                {'pro' in item && item.pro && <span className="ml-auto text-[10px] font-semibold px-1.5 py-[1px] rounded-full bg-amberLight text-amber">Pro</span>}
              </Link>
            </div>
          );
        })}
      </div>

      {isAdmin && (
        <div className="px-4 py-2 border-t border-border bg-[#FCBEBE]/10">
          <Link 
            href="/admin"
            className="flex items-center justify-center gap-1.5 w-full py-1.5 bg-red hover:bg-redDark text-onInk text-[11px] font-bold rounded transition-colors"
          >
            Admin Console →
          </Link>
        </div>
      )}

      <div className="mt-auto p-3 px-4 border-t border-border flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-[30px] h-[30px] rounded-full bg-blueLight flex items-center justify-center text-[11px] font-medium text-blue shrink-0">
            {profile ? profile.name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2) : '...'}
          </div>
          <div>
            <div className="text-[12px] font-medium leading-tight">
              {profile ? profile.name : 'Loading...'}
            </div>
            <div className="text-[11px] text-textTertiary leading-tight">
              {profile ? profile.role.charAt(0).toUpperCase() + profile.role.slice(1) : 'Owner'}
            </div>
          </div>
        </div>
        <button 
          onClick={handleLogout}
          className="p-[6px] text-textTertiary hover:text-red hover:bg-red/10 rounded-md transition-colors cursor-pointer"
          title="Sign out"
        >
          <IconLogout size={16} stroke={1.5} />
        </button>
      </div>
    </div>
  );
}
