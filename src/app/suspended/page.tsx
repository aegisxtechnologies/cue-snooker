'use client';

import React from 'react';
import { useRouter } from 'next/navigation';
import { createClientComponentClient } from '@supabase/auth-helpers-nextjs';

export default function SuspendedPage() {
  const router = useRouter();
  const supabase = createClientComponentClient();

  const handleLogout = async () => {
    await supabase.auth.signOut();
    // Clear mock session cookie if any
    document.cookie = 'cuecloud-mock-session=; path=/; expires=Thu, 01 Jan 1970 00:00:01 GMT;';
    router.push('/login');
  };

  return (
    <div className="min-h-screen bg-page flex flex-col justify-center items-center p-6">
      <div className="max-w-md w-full bg-primary border border-border rounded-xl p-8 shadow-sm text-center relative overflow-hidden">
        {/* Decorative Top Accent Bar */}
        <div className="absolute top-0 left-0 right-0 h-1.5 bg-red" />
        
        {/* Warning Icon */}
        <div className="mx-auto w-16 h-16 bg-redLight rounded-full flex items-center justify-center mb-6">
          <svg
            className="w-8 h-8 text-red"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
            xmlns="http://www.w3.org/2000/svg"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
            />
          </svg>
        </div>

        <h1 className="text-2xl font-bold text-textPrimary mb-3 font-sans">
          Club Suspended
        </h1>
        
        <p className="text-textSecondary mb-6 font-sans">
          Your snooker club access has been temporarily suspended by the system administrator. 
          Please contact support or your account representative to resolve this.
        </p>

        <div className="bg-secondary rounded-lg p-4 mb-6 text-left border border-border">
          <h2 className="text-xs uppercase tracking-wider text-textTertiary font-bold mb-2">
            Why has this happened?
          </h2>
          <ul className="text-xs text-textSecondary space-y-1 list-disc pl-4 font-sans">
            <li>Outstanding administrative issues</li>
            <li>Policy violation or system abuse</li>
            <li>Requested pause in subscription services</li>
          </ul>
        </div>

        <div className="space-y-3">
          <a
            href="mailto:support@cuecloud.pk"
            className="w-full flex items-center justify-center py-2.5 px-4 bg-red text-white hover:bg-redDark rounded-md font-medium transition-colors shadow-sm text-sm"
          >
            Contact Support
          </a>
          
          <button
            onClick={handleLogout}
            className="w-full py-2 px-4 border border-border bg-white text-textPrimary hover:bg-secondary rounded-md font-medium transition-colors text-sm"
          >
            Sign Out
          </button>
        </div>

        <div className="mt-8 text-center">
          <p className="text-xs text-textTertiary font-mono">CueCloud SaaS Admin</p>
        </div>
      </div>
    </div>
  );
}
