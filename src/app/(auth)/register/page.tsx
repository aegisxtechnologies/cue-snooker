'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { createSupabaseBrowserClient } from '@/lib/supabase-browser';
import { PASSWORD_MIN } from '@/core/password-rule';
import { errorMessage } from '@/lib/error-message';
import BrandMark from '@/components/BrandMark';
import PasswordInput from '@/components/PasswordInput';

// 16px on a phone stops iPhone Safari zooming in when a field is tapped; the original 13px returns from the small breakpoint up.
const FIELD = 'w-full px-[10px] py-2 text-[16px] sm:text-[13px] rounded-md border-0.5 border-border bg-primary text-textPrimary outline-none focus:border-[#888] font-sans';

function Field({ id, label, type, ...input }: { id: string; label: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div>
      <label htmlFor={id} className="block text-[11px] text-textSecondary mb-[5px]">{label}</label>
      {type === 'password' ? <PasswordInput id={id} className={FIELD} {...input} /> : <input id={id} type={type} className={FIELD} {...input} />}
    </div>
  );
}

export default function RegisterPage() {
  const router = useRouter();
  const supabase = createSupabaseBrowserClient();
  
  // Form fields
  const [clubName, setClubName] = useState('');
  const [city, setCity] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  
  // Status states
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [isRegistered, setIsRegistered] = useState(false);
  const [code, setCode] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  // The confirmation email carries a one-time code ({{ .Token }} in the Supabase
  // "Confirm signup" template) as well as the link. Verifying it here signs the owner
  // in, and the dashboard's first request provisions the club from the sign-up metadata.
  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = code.replace(/\D/g, '');
    if (token.length < 6) { setError('Enter the code from the email.'); return; }
    setLoading(true);
    setError(null);
    setNotice(null);
    const { data, error: verifyError } = await supabase.auth.verifyOtp({ email, token, type: 'signup' });
    setLoading(false);
    if (verifyError || !data.session) {
      setError(verifyError?.message?.toLowerCase().includes('expired')
        ? 'That code has expired. Send a new one.'
        : 'That code isn’t right. Check the latest email and try again.');
      return;
    }
    router.push('/dashboard');
  };

  const handleResend = async () => {
    setLoading(true);
    setError(null);
    setNotice(null);
    const { error: resendError } = await supabase.auth.resend({
      type: 'signup',
      email,
      options: { emailRedirectTo: `${window.location.origin}/auth/callback` },
    });
    setLoading(false);
    if (resendError) setError(resendError.message);
    else { setCode(''); setNotice('A new code is on its way.'); }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    if (!clubName || !city || !fullName || !phone || !email || !password) {
      setError('Please fill in all fields.');
      setLoading(false);
      return;
    }

    // Supabase's own floor is 6. PASSWORD_MIN matches its recommendation and the console's own forms; raise the dashboard
    // minimum (Authentication > Sign In / Providers > Email) to match, so the
    // server enforces it too and this is not only a client-side check.
    if (password.length < PASSWORD_MIN) {
      setError(`Password must be at least ${PASSWORD_MIN} characters.`);
      setLoading(false);
      return;
    }

    // Supported Supabase Auth sign-up. The club, its tables and the owner record are
    // provisioned on the first authenticated request after the email is confirmed.
    try {
      const { data, error: signUpError } = await supabase.auth.signUp({
        email,
        password,
        options: {
          emailRedirectTo: `${window.location.origin}/auth/callback`,
          data: { clubName, city, fullName, phone }
        }
      });

      setLoading(false);

      if (signUpError) {
        setError(signUpError.message);
        return;
      }

      // An already-confirmed email gets a placeholder user with no identities and no
      // email is sent, so don't ask for a code that will never arrive.
      if (!data.session && data.user && data.user.identities?.length === 0) {
        setError('This email already has an account. Sign in instead.');
        return;
      }

      // A confirmed session only comes back when email confirmation is disabled.
      if (data.session) {
        router.push('/dashboard');
      } else {
        setIsRegistered(true);
      }
    } catch (e) {
      setLoading(false);
      console.error(e);
      setError(errorMessage(e) || 'Error occurred during registration.');
    }
  };

  if (isRegistered) {
    return (
      <div className="fixed inset-0 bg-page flex items-center justify-center z-[300]">
        <div className="bg-primary border-0.5 border-border rounded-xl p-[30px] w-[340px] max-w-[calc(100vw-24px)] text-center">
          <div className="w-[50px] h-[50px] rounded-full bg-greenLight flex items-center justify-center mx-auto mb-[18px]">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="var(--green)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="20 6 9 17 4 12" />
            </svg>
          </div>
          <div className="text-[20px] font-medium mb-[8px] text-textPrimary">Enter your code</div>
          <p className="text-[12px] text-textSecondary leading-[18px] mb-[18px]">
            We sent a code to <span className="font-semibold text-textPrimary">{email}</span>.
            Enter it below to confirm your account and start your club. Check spam if it isn’t in your inbox.
          </p>
          {error && (
            <div role="alert" className="mb-3 text-[11px] text-red bg-red/10 p-2.5 rounded-md border border-red/20 text-left">{error}</div>
          )}
          {notice && (
            <div role="status" className="mb-3 text-[11px] text-greenDark bg-greenLight p-2.5 rounded-md text-left">{notice}</div>
          )}
          <form onSubmit={handleVerify}>
            <input
              aria-label="Confirmation code"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 10))}
              inputMode="numeric"
              autoComplete="one-time-code"
              placeholder="123456"
              autoFocus
              className="w-full px-[10px] py-3 mb-3 text-center text-[22px] tracking-[0.4em] rounded-md border-0.5 border-border bg-primary text-textPrimary outline-none focus:border-[#888] font-mono"
            />
            <button
              type="submit"
              disabled={loading || code.length < 6}
              className="block w-full p-[10px] rounded-md bg-textPrimary text-onInk text-[13px] font-medium hover:opacity-90 transition-opacity font-sans disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {loading ? 'Checking…' : 'Confirm and continue →'}
            </button>
          </form>
          <div className="text-[11.5px] mt-[16px]">
            <span className="text-textSecondary">No code? </span>
            <button type="button" onClick={handleResend} disabled={loading} className="text-textPrimary font-medium hover:underline disabled:opacity-50">
              Send a new one
            </button>
            <span className="text-textSecondary"> · </span>
            <Link href="/login" className="text-textPrimary font-medium hover:underline">Sign in</Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 bg-page flex items-center justify-center z-[300] overflow-y-auto py-10">
      <div className="bg-primary border-0.5 border-border rounded-xl p-[30px] w-[340px] max-w-[calc(100vw-24px)] my-auto">
        <BrandMark size={44} className="mb-3 drop-shadow-[0_2px_8px_rgba(0,0,0,0.4)]" />
        <h1 className="text-[20px] font-medium mb-[3px] text-textPrimary">Create Account</h1>
        <div className="text-[12px] text-textSecondary mb-[22px]">Register your snooker club today</div>
        
        {error && (
          <div role="alert" className="mb-4 text-[11px] text-red bg-red/10 p-2.5 rounded-md border border-red/20">
            {error}
          </div>
        )}

        <form onSubmit={handleRegister} className="space-y-3.5">
          <Field id="reg-club" label="Club Name" name="clubName" type="text" autoComplete="organization" value={clubName}
            onChange={(e) => setClubName(e.target.value)} placeholder="e.g. Star Snooker Club" required />
          <Field id="reg-city" label="City" name="city" type="text" autoComplete="address-level2" value={city}
            onChange={(e) => setCity(e.target.value)} placeholder="e.g. Rawalpindi" required />
          <Field id="reg-name" label="Owner's Full Name" name="fullName" type="text" autoComplete="name" value={fullName}
            onChange={(e) => setFullName(e.target.value)} placeholder="e.g. Ahmed Khan" required />
          <Field id="reg-phone" label="WhatsApp / Phone" name="phone" type="tel" autoComplete="tel" value={phone}
            onChange={(e) => setPhone(e.target.value)} placeholder="e.g. 03001234567" required />
          <Field id="reg-email" label="Email Address" name="email" type="email" autoComplete="email" value={email}
            onChange={(e) => setEmail(e.target.value)} placeholder="name@club.com" required />
          <Field id="reg-password" label="Password" name="password" type="password" autoComplete="new-password" value={password}
            onChange={(e) => setPassword(e.target.value)} placeholder={`•••••••• (min ${PASSWORD_MIN} chars)`} minLength={PASSWORD_MIN} required />
          
          <button 
            type="submit"
            disabled={loading}
            className="w-full p-[10px] rounded-md border-none bg-textPrimary text-onInk text-[13px] font-medium cursor-pointer hover:opacity-90 transition-opacity font-sans disabled:opacity-50 disabled:cursor-not-allowed mt-2"
          >
            {loading ? 'Sending code...' : 'Sign up →'}
          </button>
        </form>
        
        <div className="text-[11.5px] text-center mt-[18px]">
          <span className="text-textSecondary">Already have an account? </span>
          <Link href="/login" className="text-textPrimary font-medium hover:underline">
            Sign in
          </Link>
        </div>
      </div>
    </div>
  );
}
