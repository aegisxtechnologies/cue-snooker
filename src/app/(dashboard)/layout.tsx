'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Sidebar from '@/components/layout/Sidebar';
import Topbar from '@/components/layout/Topbar';
import BottomNav from '@/components/layout/BottomNav';
import GuideHost from '@/components/guide/GuideHost';

export default function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/me')
      .then((res) => res.json())
      .then((data) => {
        if (data && data.suspended === true) {
          router.push('/suspended');
        } else {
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
        <div className="flex-1 overflow-y-auto p-4 pb-[104px] md:p-[18px] md:px-5 md:pb-[18px]">
          {children}
        </div>
      </div>
      <BottomNav />
      <GuideHost />
    </div>
  );
}
