// Help and support: the owner's own requests to CueCloud and the replies. Needs the account password each time the screen is
// opened (traded for a short-lived token that lives only in this component), because the phone works offline and keeps no sign-in.
import { useEffect, useState } from 'react';
import { DEFAULT_SERVER_URL, ownerAccessToken } from './club-signup';
import { Field, TopBar } from './Settings';

interface Message { id: string; author: 'admin' | 'owner'; body: string; at: string }
interface Ticket { id: string; subject: string; status: string; createdAt: string; messages: Message[] }
const when = (iso: string) => new Date(iso).toLocaleString('en-PK', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

async function api<T>(token: string, method: 'GET' | 'POST', body?: object): Promise<T> {
  const base = DEFAULT_SERVER_URL.replace(/\/+$/, '');
  if (!base) throw new Error('The CueCloud server isn’t set up in this build.');
  let response: Response;
  try {
    response = await fetch(base + '/api/owner/support', { method, cache: 'no-store', signal: AbortSignal.timeout(20000),
      headers: { Authorization: 'Bearer ' + token, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  } catch { throw new Error('No connection. Connect to the internet and try again.'); }
  const json = await response.json().catch(() => ({})) as { error?: string } & Record<string, unknown>;
  if (!response.ok) throw new Error(json.error ?? 'Something went wrong. Try again.');
  return json as T;
}

export default function SupportScreen({ email, onBack }: { email: string; onBack: () => void }) {
  const [token, setToken] = useState('');
  const [password, setPassword] = useState('');
  const [tickets, setTickets] = useState<Ticket[] | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [composing, setComposing] = useState(false);
  const [subject, setSubject] = useState('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = async (from: string) => setTickets((await api<{ tickets: Ticket[] }>(from, 'GET')).tickets);
  const run = async (task: () => Promise<void>) => { setBusy(true); setError(''); try { await task(); } catch (cause) { setError(cause instanceof Error ? cause.message : 'Something went wrong. Try again.'); } finally { setBusy(false); } };
  const unlock = () => run(async () => {
    if (!password) throw new Error('Enter your password.');
    const next = await ownerAccessToken(email, password);
    await load(next); setToken(next); setPassword('');
  });
  useEffect(() => () => { setToken(''); }, []);

  if (!token || !tickets) return <div className="pg g16 has-bar" role="region" aria-label="Help and support">
    <TopBar title="Help and support" onBack={onBack}/>
    <div className="pg-meta">Enter your password to see your requests and replies.</div>
    <Field label="Password" type="password" value={password} onChange={setPassword} autoComplete="current-password" maxLength={72} hint={`Signed in as ${email}`}/>
    {error && <p role="alert" className="cc-error">{error}</p>}
    <button className="cc-primary" disabled={busy} onClick={() => void unlock()}>{busy ? 'Please wait…' : 'Open help and support'}</button>
  </div>;

  const open = tickets.find(ticket => ticket.id === openId) ?? null;
  const send = () => run(async () => {
    if (open) await api(token, 'POST', { ticketId: open.id, body: text });
    else await api(token, 'POST', { subject, body: text });
    setText(''); setSubject(''); setComposing(false);
    await load(token);
  });

  if (open) return <div className="pg g16" role="region" aria-label={open.subject}>
    <TopBar title={open.subject} onBack={() => { setOpenId(null); setError(''); }}/>
    <div className="pg-meta">{open.status === 'resolved' ? 'Resolved. Write below to reopen it.' : open.status === 'in_progress' ? 'We are looking into it.' : 'Waiting for our reply.'}</div>
    <ol className="support-thread" style={{ display: 'grid', gap: 10 }}>{open.messages.map(message => <li key={message.id} className="bill-card" style={{ justifySelf: message.author === 'owner' ? 'end' : 'start', maxWidth: '85%' }}>
      <p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{message.body}</p><small className="pg-meta">{message.author === 'owner' ? 'You' : 'CueCloud'} · {when(message.at)}</small></li>)}</ol>
    <label className="sr-only" htmlFor="support-reply">Your reply</label>
    <textarea id="support-reply" className="cc-textarea" rows={3} maxLength={2000} placeholder="Write a reply" value={text} onChange={event => setText(event.target.value)} style={{ width: '100%' }}/>
    {error && <p role="alert" className="cc-error">{error}</p>}
    <button className="cc-primary" disabled={busy || !text.trim()} onClick={() => void send()}>{busy ? 'Sending…' : 'Send'}</button>
  </div>;

  if (composing) return <div className="pg g16" role="region" aria-label="New request">
    <TopBar title="New request" onBack={() => { setComposing(false); setError(''); }}/>
    <Field label="Subject" value={subject} onChange={setSubject} maxLength={120} placeholder="For example, my tablet screen is cracked"/>
    <label className="sr-only" htmlFor="support-body">What do you need help with?</label>
    <textarea id="support-body" className="cc-textarea" rows={5} maxLength={2000} placeholder="What do you need help with?" value={text} onChange={event => setText(event.target.value)} style={{ width: '100%' }}/>
    {error && <p role="alert" className="cc-error">{error}</p>}
    <button className="cc-primary" disabled={busy || subject.trim().length < 3 || !text.trim()} onClick={() => void send()}>{busy ? 'Sending…' : 'Send request'}</button>
  </div>;

  return <div className="pg g16" role="region" aria-label="Help and support">
    <TopBar title="Help and support" onBack={onBack}/>
    <button className="cc-primary" onClick={() => { setComposing(true); setText(''); setError(''); }}>New request</button>
    {tickets.length ? <div className="set-list">{tickets.map(ticket => {
      const last = ticket.messages[ticket.messages.length - 1];
      return <button key={ticket.id} className="set-row" onClick={() => setOpenId(ticket.id)}>
        <span className="set-row-t"><span>{ticket.subject}</span><small>{ticket.status === 'resolved' ? 'Resolved' : last?.author === 'admin' ? 'New reply from CueCloud' : 'Waiting for our reply'}{last ? ' · ' + when(last.at) : ''}</small></span></button>;
    })}</div> : <div className="pg-meta">No requests yet. Tap New request if you need help.</div>}
  </div>;
}
