'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { STATUS_LABEL, TICKET_STATUSES, type TicketStatus } from '@/core/admin-support';
import { whenLabel } from '@/core/admin-settings';

interface Message { id: string; author: 'admin' | 'owner'; body: string; at: string }

/** The conversation, the reply box and the status control for one request. */
export default function SupportThread({ ticketId, status, messages, owner, now }: { ticketId: string; status: string; messages: Message[]; owner: string; now: number }) {
  const router = useRouter();
  const [text, setText] = useState('');
  const [author, setAuthor] = useState<'admin' | 'owner'>('admin');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  const call = async (key: string, method: string, body: unknown) => {
    setBusy(key); setError('');
    try {
      const response = await fetch('/api/admin/support/thread', { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const result = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) throw new Error(result?.error ?? 'That did not save.');
      router.refresh(); return true;
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'That did not save.'); return false; } finally { setBusy(''); }
  };

  return <>
    <div className="admin-thread-head"><h3>Conversation <span>{messages.length} {messages.length === 1 ? 'message' : 'messages'}</span></h3>
      <label className="admin-inline"><span>Status</span><select aria-label="Request status" value={status} disabled={!!busy} onChange={event => void call('status', 'PUT', { ticketId, status: event.target.value as TicketStatus })}>
        {TICKET_STATUSES.map(value => <option key={value} value={value}>{STATUS_LABEL[value]}</option>)}</select></label></div>
    {messages.length ? <ol className="admin-messages">{messages.map(message => <li key={message.id} className={message.author === 'admin' ? 'is-you' : undefined}>
      <p>{message.body}</p><small>{message.author === 'admin' ? 'You' : owner} · {whenLabel(message.at, now)}</small></li>)}</ol> : <p className="owner-empty">No messages yet.</p>}
    <form className="admin-reply" onSubmit={async event => { event.preventDefault(); if (await call('reply', 'POST', { ticketId, author, body: text })) setText(''); }}>
      <label className="sr-only" htmlFor="reply-text">Write a reply</label>
      <textarea id="reply-text" rows={3} maxLength={2000} placeholder={author === 'admin' ? 'Write a reply' : 'Paste what the owner said'} value={text} onChange={event => setText(event.target.value)} required/>
      {error && <p role="alert" className="admin-error">{error}</p>}
      <div className="admin-reply-row">
        <label className="admin-inline"><span>Written by</span><select aria-label="Who wrote this message" value={author} onChange={event => setAuthor(event.target.value as 'admin' | 'owner')}>
          <option value="admin">You</option><option value="owner">The owner (logging it)</option></select></label>
        <button type="submit" className="owner-button owner-primary" disabled={!!busy || !text.trim()}>{busy === 'reply' ? 'Saving…' : author === 'admin' ? 'Send' : 'Log message'}</button>
      </div>
      <p className="owner-muted admin-hint">Replies are saved here. They are not sent to the owner automatically; use WhatsApp to send it.</p>
    </form>
  </>;
}
