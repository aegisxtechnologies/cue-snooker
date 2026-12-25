'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { createSupabaseBrowserClient } from '@/lib/supabase-browser';
import BrandMark from '@/components/BrandMark';
import PasswordInput from '@/components/PasswordInput';

// 16px on a phone stops iPhone Safari zooming in when a field is tapped; the original 13px returns from the small breakpoint up.
const FIELD = 'w-full px-[10px] py-2 text-[16px] sm:text-[13px] rounded-md border-0.5 border-border bg-primary text-textPrimary outline-none focus:border-[#888] font-sans';

export default function LoginPage() {
  const supabase = createSupabaseBrowserClient();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  // Set after a password reset; read here (not during render) so the server and browser render the same first frame.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('reset') === '1') setNotice('Password updated. Sign in with your new password.');
  }, []);

  const handleLogin = async (event: React.FormEvent) => {
    event.preventDefault();
    setLoading(true);
    setError(null);

    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });
    setLoading(false);
    
    if (!error) {
      const next = new URLSearchParams(window.location.search).get('next');
      // Reload /login so the middleware picks the destination: the super admin goes to /admin,
      // club users to /dashboard, and next=/overview is kept.
      window.location.assign(next === '/overview' ? '/login?next=/overview' : '/login');
    } else {
      if (error.message === 'Invalid login credentials') {
        setError('Invalid email or password');
      } else {
        setError(error.message);
      }
    }
  };

  return (
    <div className="fixed inset-0 bg-page flex items-center justify-center z-[300] overflow-y-auto">
      <form onSubmit={handleLogin} className="bg-primary border-0.5 border-border rounded-xl p-[30px] w-[300px] max-w-[calc(100vw-24px)]">
        <BrandMark size={44} className="mb-3 drop-shadow-[0_2px_8px_rgba(0,0,0,0.4)]" />
        <h1 className="text-[20px] font-medium mb-[3px]">CueCloud</h1>
        <div className="text-[12px] text-textSecondary mb-[22px]">Sign in to your club</div>
        
        {notice && !error && (
          <div role="status" className="mb-3 text-[11px] text-greenDark bg-greenLight p-2 rounded-md">
            {notice}
          </div>
        )}

        {error && (
          <div role="alert" className="mb-3 text-[11px] text-red bg-red/10 p-2 rounded-md border border-red/20">
            {error}
          </div>
        )}

        <div className="mb-3">
          <label htmlFor="login-email" className="block text-[11px] text-textSecondary mb-[5px]">Email</label>
          <input 
            id="login-email"
            name="email"
            type="email"
            autoComplete="username"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="name@club.com" 
            required
            className={FIELD}
          />
        </div>
        
        <div className="mb-2">
          <label htmlFor="login-password" className="block text-[11px] text-textSecondary mb-[5px]">Password</label>
          <PasswordInput
            id="login-password"
            name="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••" 
            required
            className={FIELD}
          />
        </div>
        
        <div className="text-right mb-4">
          <Link href="/forgot-password" className="text-[11.5px] text-textSecondary hover:text-textPrimary hover:underline">
            Forgot password?
          </Link>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full p-[10px] rounded-md border-none bg-textPrimary text-onInk text-[13px] font-medium cursor-pointer hover:opacity-90 font-sans disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {loading ? 'Signing in...' : 'Sign in →'}
        </button>
        
        <div className="text-[11.5px] text-center mt-[18px] mb-[4px]">
          <span className="text-textSecondary">Don&apos;t have an account? </span>
          <Link href="/register" className="text-textPrimary font-medium hover:underline">
            Register club
          </Link>
        </div>
        
        <div className="text-[11px] text-textSecondary text-center mt-[14px]">
          CueCloud · Snooker club management
        </div>
      </form>
    </div>
  );
}
