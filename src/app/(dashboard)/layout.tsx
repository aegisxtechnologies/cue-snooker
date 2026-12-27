'use client';

import { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import Sidebar from '@/components/layout/Sidebar';
import Topbar from '@/components/layout/Topbar';
import BottomNav from '@/components/layout/BottomNav';
import GuideHost from '@/components/guide/GuideHost';
import { Brand } from '@/components/BrandMark';
import MoreMenu from '@/components/layout/MoreMenu';
import Announcements from '@/components/layout/Announcements';
import FreeWebGate, { FREE_WEB_PAGES } from '@/components/layout/FreeWebGate';

export default function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [loading, setLoading] = useState(true);
  const [clubName, setClubName] = useState('');
  const [city, setCity] = useState('');
  // free: the club is not on Pro (or this is a website staff login). The website is part of Pro, so only Plan and billing and Help are open.
  const [me, setMe] = useState<{ owner: boolean; connected: boolean; payLater: boolean; free: boolean }>({ owner: false, connected: false, payLater: false, free: false });

  useEffect(() => {
    fetch('/api/me')
      .then((res) => res.json())
      .then((data) => {
        if (data && data.suspended === true) {
          router.push('/suspended');
        } else {
          if (typeof data?.clubName === 'string') setClubName(data.clubName);
          if (typeof data?.city === 'string') setCity(data.city);
          setMe({ owner: data?.role === 'owner', connected: data?.role === 'owner' && (data?.sync === 'synced' || data?.sync === 'paused'), payLater: data?.sync === 'synced', free: data?.sync === 'legacy' });
          setLoading(false);
        }
      })
      .catch((err) => {
        console.error('Error verifying club status:', err);
        setLoading(false);
      });
  }, [router]);

  if (loading) {
    return (
      <div className="cue-theme flex h-screen items-center justify-center bg-page">
        <div className="flex flex-col items-center gap-2">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-red border-t-transparent" />
          <p className="text-sm text-textSecondary font-sans">Verifying access...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="cue-theme flex h-screen overflow-hidden">
      <Sidebar />
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <Topbar />
        {/* Phone-width screens have no sidebar, so the name and mark sit in a slim bar at the top, as in the phone app. */}
        <header className="md:hidden flex items-center px-4 py-3 border-b border-border bg-primary shrink-0">
          <Brand size={28} sub={clubName}/>
          {me.owner && !me.free && <MoreMenu connected={me.connected} payLater={me.payLater}/>}
        </header>
        <div className="flex-1 overflow-y-auto p-4 pb-[104px] md:p-[18px] md:px-5 md:pb-[18px]">
          <Announcements pro={me.connected} city={city} />
          {me.free && !FREE_WEB_PAGES.some(page => pathname.startsWith(page)) ? <FreeWebGate owner={me.owner} /> : children}
        </div>
      </div>
      {!me.free && <BottomNav />}
      {!me.free && <GuideHost />}
    </div>
  );
}
