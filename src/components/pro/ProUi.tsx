'use client';

import Link from 'next/link';
import { useCallback, useRef, useState, type ReactNode } from 'react';
import { ProClientError } from '@/lib/pro-client';

// Small pieces shared by the website's Pro screens (Staff, Shifts, Backups, WhatsApp summary, Billing), in the look of DevicesScreen.

export const BUTTON = 'w-full h-11 rounded-md text-[14px] font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';
export const PRIMARY = `${BUTTON} bg-green text-onAccent hover:opacity-90`;
export const DANGER = `${BUTTON} bg-red text-onInk hover:opacity-90`;
export const OUTLINE = 'w-full h-10 rounded-md border border-border text-[13px] text-textSecondary hover:bg-secondary cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';
export const FIELD = 'w-full h-11 px-3 rounded-md border border-border bg-secondary text-[16px] sm:text-[14px] outline-none focus:border-green';
export const CARD = 'bg-primary border border-border rounded-2xl p-4';

export const rs = (amount: number) => 'Rs ' + Math.round(amount).toLocaleString('en-PK');
export const longDate = (iso: string | null | undefined) => iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
export const clock = (iso: string) => new Date(iso).toLocaleTimeString('en-PK', { hour: 'numeric', minute: '2-digit' });
export const initials = (name: string) => name.split(/\s+/).filter(Boolean).map(part => part[0]).join('').toUpperCase().slice(0, 2) || '?';
export const messageOf = (cause: unknown) => cause instanceof Error && cause.message ? cause.message : 'Something went wrong. Try again.';

/** Whether an API refusal means the club is not on an active Pro plan (or is not connected to the phones yet). */
export function lockedReason(cause: unknown): 'pro' | 'connect' | null {
  if (!(cause instanceof ProClientError)) return null;
  if (cause.status === 402 || cause.code === 'PRO_REQUIRED' || cause.code === 'CLUB_UNAVAILABLE') return 'pro';
  if (cause.code === 'CLUB_NOT_CONNECTED') return 'connect';
  return null;
}

export function PageHeader({ title, note, children }: { title: string; note?: string; children?: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 mb-1">
      <div className="min-w-0">
        <h1 className="text-[22px] font-bold tracking-tight">{title}</h1>
        {note && <p className="text-[12px] text-textSecondary mt-0.5">{note}</p>}
      </div>
      {children}
    </div>
  );
}

/** What a Pro screen shows when it cannot open: the club is not on Pro, or not yet connected to the phones. */
export function Locked({ reason, feature }: { reason: 'pro' | 'connect'; feature: string }) {
  return (
    <div className={`${CARD} text-center py-8`} role="status">
      {reason === 'pro' ? <>
        <p className="text-[14px] font-semibold mb-1">{feature} is part of CueCloud Pro</p>
        <p className="text-[13px] text-textSecondary mb-4">Your plan is not active right now. Nothing has been deleted.</p>
        <Link href="/billing" className="inline-flex items-center h-10 px-4 rounded-md bg-green text-onAccent text-[13px] font-semibold">See plan and billing</Link>
      </> : <>
        <p className="text-[14px] font-semibold mb-1">Connect this club to your phones first</p>
        <p className="text-[13px] text-textSecondary">Open Settings in the CueCloud phone app, sign in as the owner and turn on sync. Then come back here.</p>
      </>}
    </div>
  );
}

export function LoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return <div className={`${CARD} text-center py-8 text-[13px] text-textSecondary`} role="alert">{message} <button className="underline cursor-pointer" onClick={onRetry}>Try again</button></div>;
}

export function ErrorText({ children }: { children: ReactNode }) {
  return <p role="alert" className="mb-3 rounded-md bg-red/10 text-red text-[13px] px-3 py-2">{children}</p>;
}

/** A short message at the bottom of the screen, as after a change on the phone. */
export function useToast() {
  const [note, setNote] = useState('');
  const timer = useRef<number | undefined>(undefined);
  const show = useCallback((message: string) => {
    setNote(message);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setNote(''), 4000);
  }, []);
  const toast = note ? <div role="status" className="fixed bottom-24 md:bottom-6 left-1/2 -translate-x-1/2 z-[110] bg-secondary border border-border rounded-lg px-4 py-2.5 text-[13px] shadow-lg">{note}</div> : null;
  return { show, toast };
}

export function Field({ id, label, hint, children }: { id: string; label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="mb-3">
      <label htmlFor={id} className="block text-[12px] text-textSecondary mb-1.5">{label}</label>
      {children}
      {hint && <p className="text-[11px] text-textTertiary mt-1">{hint}</p>}
    </div>
  );
}
