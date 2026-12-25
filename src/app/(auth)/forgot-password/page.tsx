'use client';

import { useState } from 'react';
import Link from 'next/link';
import { createSupabaseBrowserClient } from '@/lib/supabase-browser';
import BrandMark from '@/components/BrandMark';
import PasswordInput from '@/components/PasswordInput';
import { PASSWORD_MIN, passwordProblem } from '@/core/password-rule';
import { cleanResetCode, resetEmailProblem, resetRequestMessage, resetSaveMessage, resetVerifyMessage, RESET_CODE_MIN, type AuthFault } from '@/core/password-reset';

// 16px on a phone stops iPhone Safari zooming in when a field is tapped; the original 13px returns from the small breakpoint up.
const FIELD = 'w-full px-[10px] py-2 text-[16px] sm:text-[13px] rounded-md border-0.5 border-border bg-primary text-textPrimary outline-none focus:border-[#888] font-sans';
const BUTTON = 'w-full p-[10px] rounded-md border-none bg-textPrimary text-onInk text-[13px] font-medium cursor-pointer hover:opacity-90 font-sans disabled:opacity-50 disabled:cursor-not-allowed';

type Step = 'email' | 'code' | 'password';

/**
 * Three steps on one page, the same as the phone app: the owner's email, the code Supabase emails them, then a new password.
 * The code opens a short session that is used once to set the password; the owner is then signed out and signs in with the new one.
 */
export default function ForgotPasswordPage() {
  const supabase = createSupabaseBrowserClient();
  const [step, setStep] = useState<Step>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const fault = (error: unknown): AuthFault => (typeof error === 'object' && error !== null ? error as AuthFault : {});

  const sendCode = async (event?: React.FormEvent) => {
    event?.preventDefault();
    const problem = resetEmailProblem(email);
    if (problem) { setError(problem); return; }
    setLoading(true); setError(null); setNotice(null);
    const { error: sendError } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase());
    setLoading(false);
    if (sendError) { setError(resetRequestMessage(fault(sendError))); return; }
    setCode('');
    setStep('code');
    setNotice('If that email has an account, a 6-digit code is on its way. Check spam too.');
  };

  const checkCode = async (event: React.FormEvent) => {
    event.preventDefault();
    if (code.length < RESET_CODE_MIN) { setError('Enter the code from the email.'); return; }
    setLoading(true); setError(null); setNotice(null);
    const { data, error: verifyError } = await supabase.auth.verifyOtp({ email: email.trim().toLowerCase(), token: code, type: 'recovery' });
    setLoading(false);
    if (verifyError || !data.session) { setError(resetVerifyMessage(fault(verifyError))); return; }
    setPassword('');
    setStep('password');
  };

  const savePassword = async (event: React.FormEvent) => {
    event.preventDefault();
    const problem = passwordProblem(password);
    if (problem) { setError(problem); return; }
    setLoading(true); setError(null);
    const { error: saveError } = await supabase.auth.updateUser({ password });
    if (saveError) { setLoading(false); setError(resetSaveMessage(fault(saveError))); return; }
    // The code only proved who they are. They sign in again with the new password, on this browser and everywhere else.
    await supabase.auth.signOut({ scope: 'global' });
    window.location.assign('/login?reset=1');
  };

  const shell = (children: React.ReactNode) => (
    <div className="fixed inset-0 bg-page flex items-center justify-center z-[300] overflow-y-auto">
      <div className="bg-primary border-0.5 border-border rounded-xl p-[30px] w-[300px] max-w-[calc(100vw-24px)]">
        <BrandMark size={44} className="mb-3 drop-shadow-[0_2px_8px_rgba(0,0,0,0.4)]" />
        {children}
      </div>
    </div>
  );
  const messages = (
    <>
      {error && <div role="alert" className="mb-3 text-[11px] text-red bg-red/10 p-2 rounded-md border border-red/20">{error}</div>}
      {notice && <div role="status" className="mb-3 text-[11px] text-greenDark bg-greenLight p-2 rounded-md">{notice}</div>}
    </>
  );
  const back = <div className="text-[11.5px] text-center mt-[18px]"><Link href="/login" className="text-textPrimary font-medium hover:underline">Back to sign in</Link></div>;

  if (step === 'code') {
    return shell(
      <form onSubmit={checkCode}>
        <h1 className="text-[20px] font-medium mb-[3px]">Enter your code</h1>
        <div className="text-[12px] text-textSecondary mb-[18px]">We sent it to <span className="font-semibold text-textPrimary">{email.trim()}</span>.</div>
        {messages}
        <input aria-label="Reset code" value={code} onChange={(e) => setCode(cleanResetCode(e.target.value))} inputMode="numeric" autoComplete="one-time-code" placeholder="123456" autoFocus
          className="w-full px-[10px] py-3 mb-3 text-center text-[22px] tracking-[0.4em] rounded-md border-0.5 border-border bg-primary text-textPrimary outline-none focus:border-[#888] font-mono" />
        <button type="submit" disabled={loading || code.length < RESET_CODE_MIN} className={BUTTON}>{loading ? 'Checking…' : 'Continue →'}</button>
        <div className="text-[11.5px] text-center mt-[16px]">
          <span className="text-textSecondary">No code? </span>
          <button type="button" onClick={() => void sendCode()} disabled={loading} className="text-textPrimary font-medium hover:underline disabled:opacity-50">Send a new one</button>
          <span className="text-textSecondary"> · </span>
          <button type="button" onClick={() => { setStep('email'); setError(null); setNotice(null); }} className="text-textPrimary font-medium hover:underline">Change email</button>
        </div>
        {back}
      </form>
    );
  }

  if (step === 'password') {
    return shell(
      <form onSubmit={savePassword}>
        <h1 className="text-[20px] font-medium mb-[3px]">New password</h1>
        <div className="text-[12px] text-textSecondary mb-[18px]">Use at least {PASSWORD_MIN} characters. You’ll sign in with it next.</div>
        {messages}
        <div className="mb-5">
          <label htmlFor="reset-password" className="block text-[11px] text-textSecondary mb-[5px]">New password</label>
          <PasswordInput id="reset-password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder={`At least ${PASSWORD_MIN} characters`} minLength={PASSWORD_MIN} maxLength={72} required autoFocus className={FIELD} />
        </div>
        <button type="submit" disabled={loading} className={BUTTON}>{loading ? 'Saving…' : 'Save password'}</button>
        {back}
      </form>
    );
  }

  return shell(
    <form onSubmit={sendCode} noValidate>
      <h1 className="text-[20px] font-medium mb-[3px]">Reset your password</h1>
      <div className="text-[12px] text-textSecondary mb-[18px]">Enter the email you signed up with. We’ll send a 6-digit code to set a new password.</div>
      {messages}
      <div className="mb-5">
        <label htmlFor="reset-email" className="block text-[11px] text-textSecondary mb-[5px]">Email</label>
        <input id="reset-email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@club.com" required autoFocus className={FIELD} />
      </div>
      <button type="submit" disabled={loading} className={BUTTON}>{loading ? 'Sending…' : 'Send code'}</button>
      {back}
    </form>
  );
}
