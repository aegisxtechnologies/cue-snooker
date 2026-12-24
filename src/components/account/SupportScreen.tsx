'use client';

import { useCallback, useEffect, useState } from 'react';
import { proApi } from '@/lib/pro-client';

interface Message { id: string; author: 'admin' | 'owner'; body: string; at: string }
interface Ticket { id: string; subject: string; status: string; createdAt: string; messages: Message[] }
const when = (iso: string) => new Date(iso).toLocaleString('en-PK', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const message = (cause: unknown) => cause instanceof Error && cause.message ? cause.message : 'Something went wrong. Try again.';

/** Help and support: the owner's own requests to CueCloud and the replies, the same thread the phone app shows. */
export default function SupportScreen() {
  const [tickets, setTickets] = useState<Ticket[] | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [composing, setComposing] = useState(false);
  const [subject, setSubject] = useState('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [loadError, setLoadError] = useState('');

  const load = useCallback(async () => {
    try { setTickets((await proApi<{ tickets: Ticket[] }>('/api/owner/support')).tickets); setLoadError(''); }
    catch (cause) { setLoadError(message(cause)); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const open = tickets?.find(ticket => ticket.id === openId) ?? null;
  const send = async () => {
    setBusy(true); setError('');
    try {
      await proApi('/api/owner/support', 'POST', open ? { ticketId: open.id, body: text } : { subject, body: text });
      setText(''); setSubject(''); setComposing(false);
      await load();
    } catch (cause) { setError(message(cause)); }
    setBusy(false);
  };

  const field = 'w-full px-3 py-2 rounded-md border border-border bg-secondary text-textPrimary text-[14px] outline-none focus:border-green';
  const back = (label: string, go: () => void) => <button onClick={go} className="text-[13px] text-textSecondary hover:text-textPrimary self-start">‹ {label}</button>;

  if (loadError) return <div className="bg-primary rounded-lg border border-border p-8 text-center text-[13px] text-textSecondary" role="alert">{loadError} <button className="underline" onClick={() => void load()}>Try again</button></div>;
  if (!tickets) return <div className="text-[13px] text-textSecondary p-4" role="status">Loading your requests…</div>;

  if (open) return (
    <div className="flex flex-col gap-3 max-w-[640px]">
      {back('Help and support', () => { setOpenId(null); setError(''); })}
      <h1 className="text-[20px] font-bold">{open.subject}</h1>
      <div className="text-[12px] text-textSecondary">{open.status === 'resolved' ? 'Resolved. Write below to reopen it.' : open.status === 'in_progress' ? 'We are looking into it.' : 'Waiting for our reply.'}</div>
      <ol className="grid gap-2.5">
        {open.messages.map(item => (
          <li key={item.id} className={`rounded-xl border border-border p-3 max-w-[85%] ${item.author === 'owner' ? 'justify-self-end bg-secondary' : 'justify-self-start bg-primary'}`}>
            <p className="whitespace-pre-wrap break-words text-[14px]">{item.body}</p>
            <small className="text-[11px] text-textSecondary">{item.author === 'owner' ? 'You' : 'CueCloud'} · {when(item.at)}</small>
          </li>
        ))}
      </ol>
      <label className="sr-only" htmlFor="support-reply">Your reply</label>
      <textarea id="support-reply" rows={3} maxLength={2000} placeholder="Write a reply" value={text} onChange={event => setText(event.target.value)} className={field} />
      {error && <p role="alert" className="rounded-md bg-red/10 text-red text-[13px] px-3 py-2">{error}</p>}
      <button disabled={busy || !text.trim()} onClick={() => void send()} className="h-11 rounded-md bg-green text-onAccent text-[14px] font-semibold disabled:opacity-50">{busy ? 'Sending…' : 'Send'}</button>
    </div>
  );

  if (composing) return (
    <div className="flex flex-col gap-3 max-w-[640px]">
      {back('Help and support', () => { setComposing(false); setError(''); })}
      <h1 className="text-[20px] font-bold">New request</h1>
      <label className="text-[12px] text-textSecondary" htmlFor="support-subject">Subject</label>
      <input id="support-subject" value={subject} maxLength={120} placeholder="For example, my tablet screen is cracked" onChange={event => setSubject(event.target.value)} className={field} />
      <label className="text-[12px] text-textSecondary" htmlFor="support-body">What do you need help with?</label>
      <textarea id="support-body" rows={5} maxLength={2000} value={text} onChange={event => setText(event.target.value)} className={field} />
      {error && <p role="alert" className="rounded-md bg-red/10 text-red text-[13px] px-3 py-2">{error}</p>}
      <button disabled={busy || subject.trim().length < 3 || !text.trim()} onClick={() => void send()} className="h-11 rounded-md bg-green text-onAccent text-[14px] font-semibold disabled:opacity-50">{busy ? 'Sending…' : 'Send request'}</button>
    </div>
  );

  return (
    <div className="flex flex-col gap-3 max-w-[640px]">
      <div className="flex items-center justify-between gap-3 min-h-[48px]">
        <h1 className="text-[22px] font-bold tracking-tight">Help and support</h1>
        <button onClick={() => { setComposing(true); setText(''); setError(''); }} className="h-10 px-4 rounded-md bg-green text-onAccent text-[13px] font-semibold">New request</button>
      </div>
      {tickets.length ? (
        <div className="bg-primary border border-border rounded-2xl overflow-hidden">
          {tickets.map(ticket => {
            const last = ticket.messages[ticket.messages.length - 1];
            return (
              <button key={ticket.id} onClick={() => setOpenId(ticket.id)} className="block w-full text-left px-4 py-3 border-b border-border last:border-b-0 hover:bg-secondary cursor-pointer">
                <span className="block text-[14px] font-medium">{ticket.subject}</span>
                <small className="text-[12px] text-textSecondary">{ticket.status === 'resolved' ? 'Resolved' : last?.author === 'admin' ? 'New reply from CueCloud' : 'Waiting for our reply'}{last ? ' · ' + when(last.at) : ''}</small>
              </button>
            );
          })}
        </div>
      ) : <div className="text-[13px] text-textSecondary">No requests yet. Tap New request if you need help.</div>}
    </div>
  );
}
