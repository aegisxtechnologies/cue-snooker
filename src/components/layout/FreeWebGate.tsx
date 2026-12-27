'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import BrandMark from '@/components/BrandMark';
import { createSupabaseBrowserClient } from '@/lib/supabase-browser';

/** Pages a Free owner can still open on the website: starting Pro, and asking CueCloud for help. */
export const FREE_WEB_PAGES = ['/billing', '/support'];

/**
 * The website is part of CueCloud Pro. On the Free plan the club is run in the phone app (it works offline and keeps the club on the
 * phone), so a Free owner who signs in here is told that, and can start Pro, ask for help or sign out.
 */
export default function FreeWebGate({ owner }: { owner: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const signOut = async () => {
    setBusy(true);
    await createSupabaseBrowserClient().auth.signOut();
    router.push('/login');
  };
  return (
    <div className="max-w-[460px] mx-auto mt-6 md:mt-16 bg-primary border border-border rounded-2xl p-6 text-center">
      <BrandMark size={56} className="mx-auto mb-4 drop-shadow-[0_2px_8px_rgba(0,0,0,0.4)]" />
      <h1 className="text-[20px] font-bold tracking-tight mb-2">The website is part of CueCloud Pro</h1>
      <p className="text-[14px] text-textSecondary leading-relaxed mb-5">
        {owner
          ? 'On the Free plan, run your club in the CueCloud phone app. It works without internet and keeps everything on your phone. With Pro you can also use the website, on any computer, with your phones in sync.'
          : 'This club uses the CueCloud phone app. Ask the club owner if you need the website: it comes with CueCloud Pro.'}
      </p>
      {owner && <Link href="/billing" className="flex items-center justify-center w-full h-11 rounded-md bg-green text-onAccent text-[14px] font-semibold mb-2">Start CueCloud Pro</Link>}
      {owner && <Link href="/support" className="flex items-center justify-center w-full h-10 rounded-md border border-border text-[13px] text-textSecondary hover:bg-secondary mb-2">Help and support</Link>}
      <button onClick={() => void signOut()} disabled={busy} className="w-full h-10 rounded-md border border-border text-[13px] text-textSecondary hover:bg-secondary disabled:opacity-50">{busy ? 'Signing out…' : 'Sign out'}</button>
    </div>
  );
}
