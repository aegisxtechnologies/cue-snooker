'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { createClientComponentClient } from '@supabase/auth-helpers-nextjs';
import { 
  IconLayoutDashboard, 
  IconBuildingStore, 
  IconUserPlus, 
  IconMessage2, 
  IconBrandWhatsapp, 
  IconActivity, 
  IconChartBar, 
  IconBell, 
  IconHistory,
  IconLogout 
} from '@tabler/icons-react';

export default function AdminSidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const supabase = createClientComponentClient();
  
  const [profile, setProfile] = useState<{ email: string } | null>(null);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session?.user) {
        setProfile({ email: session.user.email || 'Super Admin' });
      } else {
        // Mock fallback if needed
        setProfile({ email: 'abdullah@gmail.com' });
      }
    });
  }, [supabase]);

  const handleLogout = async () => {
    await supabase.auth.signOut();
    document.cookie = 'cuecloud-mock-session=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT';
    router.push('/login');
  };

  const navItems = [
    { name: 'System Overview', path: '/admin', icon: IconLayoutDashboard, exact: true },
    { name: 'Clubs Management', path: '/admin/clubs', icon: IconBuildingStore },
    { name: 'Onboard New Club', path: '/admin/onboard', icon: IconUserPlus },
    { name: 'Support Tickets', path: '/admin/support', icon: IconMessage2 },
    { name: 'WhatsApp Logs', path: '/admin/whatsapp', icon: IconBrandWhatsapp },
    { name: 'System Health', path: '/admin/health', icon: IconActivity },
    { name: 'Usage Analytics', path: '/admin/analytics', icon: IconChartBar },
    { name: 'Club Devices & Stats', path: '/admin/devices', icon: IconActivity },
    { name: 'Broadcasts', path: '/admin/announcements', icon: IconBell },
    { name: 'Audit Logs', path: '/admin/audit', icon: IconHistory },
  ];

  return (
    <div className="w-[220px] shrink-0 bg-primary border-r border-border flex flex-col h-screen">
      {/* Brand Header */}
      <div className="p-4 border-b border-border">
        <div className="flex items-center gap-2">
          <div className="w-6 h-6 rounded-md bg-red flex items-center justify-center font-bold text-white text-xs">C</div>
          <span className="text-[15px] font-bold tracking-tight text-textPrimary font-sans">CueCloud</span>
        </div>
        <div className="text-[11px] text-textTertiary mt-[2px] font-mono tracking-wider uppercase">SuperAdmin Console</div>
      </div>

      {/* Navigation */}
      <div className="flex-1 overflow-y-auto py-2">
        <div className="text-[10px] font-bold tracking-[.07em] uppercase text-textTertiary px-4 pt-3 pb-[3px]">
          Control Center
        </div>
        {navItems.map((item) => {
          // Determine if active route
          const active = item.exact 
            ? pathname === item.path 
            : pathname === item.path || pathname.startsWith(item.path + '/');

          return (
            <Link 
              key={item.path}
              href={item.path}
              className={`flex items-center gap-[9px] px-4 py-2 text-[13px] cursor-pointer transition-colors duration-150 select-none ${
                active 
                  ? 'bg-secondary text-textPrimary font-semibold border-r-2 border-red' 
                  : 'text-textSecondary hover:bg-secondary hover:text-textPrimary'
              }`}
            >
              <item.icon 
                size={16} 
                stroke={active ? 2 : 1.5} 
                className={active ? 'text-red' : 'text-textTertiary'} 
              />
              {item.name}
            </Link>
          );
        })}
      </div>

      {/* Return to Dashboard Shortcut */}
      <div className="px-4 py-2.5 border-t border-border bg-secondary/35">
        <Link 
          href="/dashboard"
          className="flex items-center justify-center gap-1.5 w-full py-1.5 border border-border bg-white hover:bg-secondary text-textSecondary hover:text-textPrimary text-[11px] font-bold rounded transition-colors"
        >
          ← Return to Dashboard
        </Link>
      </div>

      {/* Footer Profile & Logout */}
      <div className="mt-auto p-3 px-4 border-t border-border flex items-center justify-between bg-primary">
        <div className="flex items-center gap-2 overflow-hidden">
          <div className="w-[30px] h-[30px] rounded-full bg-redLight border border-red/20 flex items-center justify-center text-[11px] font-bold text-red shrink-0">
            SA
          </div>
          <div className="min-w-0">
            <div className="text-[12px] font-semibold text-textPrimary leading-tight truncate">
              {profile ? profile.email.split('@')[0] : 'Admin'}
            </div>
            <div className="text-[11px] text-textTertiary leading-tight truncate font-mono">
              {profile ? profile.email : 'abdullah@gmail.com'}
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
