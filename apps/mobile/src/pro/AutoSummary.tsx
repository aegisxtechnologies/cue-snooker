import { useEffect, useState } from 'react';
import { summaryPhone, type SummaryRecipient, type SummarySettings } from '../../../../src/core/pro-cloud';
import type { DurableClubRepository } from '../durable-club';
import { shareReport } from '../share-report';
import { Chevron, Field, TopBar } from '../Settings';
import { Sheet } from '../TableSheets';
import { initialsOf, messageOf } from './ProUi';

const sections = [
  { key: 'sales', label: 'Sales and cash', detail: 'Net sales, cash and unpaid bills' },
  { key: 'tables', label: 'Games per table', detail: 'Games and sales by table' },
  { key: 'shifts', label: 'Staff shifts', detail: 'Cash by person' },
] as const;
/** A chat with one number, with the message already typed. Numbers are saved as +92…, wa.me wants the digits only. */
const chatLink = (phone: string, text: string) => `https://wa.me/${phone.replace(/\D/g, '')}?text=${encodeURIComponent(text)}`;

/**
 * The WhatsApp summary, sent by hand: today's totals are written for the owner, who opens WhatsApp with the message ready and presses
 * Send. Nothing is sent automatically, so there is no cost. The saved numbers and what to include are kept for next time.
 */
export default function AutoSummary({ repository, onNavigate, onToast }: {
  repository: DurableClubRepository; preview?: boolean; onNavigate: (path: string) => void; onToast: (message: string) => void;
}) {
  const [settings, setSettings] = useState<SummarySettings | null>(null);
  const [text, setText] = useState('');
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const status = repository.status();
  const connectedOwner = status.paired && status.currentStaff?.role === 'owner';
  const run = async (action: () => Promise<void>) => {
    setBusy(true); setError('');
    try { await action(); } catch (cause) { setError(messageOf(cause)); }
    finally { setBusy(false); }
  };
  const loadText = async () => { setText((await repository.previewSummary()).text); };
  const load = async () => { setSettings((await repository.getSummary()).settings); await loadText(); };
  // Loaded once when the screen opens (and again if the owner connects); `load` itself changes on every render.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (connectedOwner) void run(load); }, [repository, connectedOwner]);

  if (!connectedOwner) return <div className="pg g16 has-bar">
    <TopBar title="WhatsApp summary" onBack={() => onNavigate('/settings')}/>
    <p className="pg-meta">Connect this club and sign in as the owner to send today’s summary.</p>
    <button className="cc-primary" onClick={() => onNavigate('/settings/pro/sync')}>Devices and sync</button>
  </div>;

  // Every change is saved at once, with nightly sending off (it is sent by hand now), and the message is written again.
  const persist = (next: SummarySettings, done?: string) => run(async () => {
    const result = await repository.updateSummary({ ...next, enabled: false });
    setSettings(result.settings);
    await loadText();
    if (done) onToast(done);
  });

  return <div className="pg g16 has-bar">
    <TopBar title="WhatsApp summary" onBack={() => onNavigate('/settings')}/>
    <p className="pg-meta">Today’s totals, written for you. Open WhatsApp and press Send. Free, nothing is sent automatically.</p>
    <div className="bill-card pro-sync-card">
      <div className="bill-card-top"><b>Today’s message</b><button className="cc-cancel" disabled={busy} onClick={() => void run(loadText)}>{busy ? 'Updating…' : 'Refresh'}</button></div>
      <pre className="pro-summary-text">{text || (busy ? 'Loading…' : 'Nothing to show yet.')}</pre>
    </div>
    <button className="wa-send" disabled={busy || !text} onClick={() => void run(() => shareReport(text))}>Share on WhatsApp</button>

    {settings && <>
      <h2 className="set-h2">Send to</h2>
      <div className="set-list">
        {settings.recipients.map(row => <div className="set-row static" key={row.id}>
          <span className="cs-ava" aria-hidden>{initialsOf(row.name)}</span>
          <span className="set-row-t"><span>{row.name}</span><small>{row.phone}</small></span>
          <a className="cc-outline" style={{ width: 'auto', padding: '0 14px', minHeight: 36 }} href={chatLink(row.phone, text)} target="_blank" rel="noopener noreferrer">Send</a>
          <button className="set-link" disabled={busy} aria-label={'Remove ' + row.name} onClick={() => void persist({ ...settings, recipients: settings.recipients.filter(item => item.id !== row.id) }, `${row.name} removed`)}>Remove</button>
        </div>)}
        <button className="set-row" disabled={busy || settings.recipients.length >= 10} onClick={() => setAdding(true)}><span className="set-row-t">{settings.recipients.length >= 10 ? 'Up to 10 numbers' : 'Add a number'}</span><Chevron/></button>
      </div>
      <p className="pg-meta">Save the people you send it to most, such as a partner or manager. Send opens a chat with them and the message ready.</p>
      <h2 className="set-h2">Include</h2>
      <div className="set-list">{sections.map(section => <label className="set-row" key={section.key}>
        <span className="set-row-t"><span>{section.label}</span><small>{section.detail}</small></span>
        <input className="pro-summary-toggle" type="checkbox" disabled={busy} checked={settings[section.key]} onChange={event => void persist({ ...settings, [section.key]: event.target.checked })}/>
      </label>)}</div>
    </>}
    {error && <p role="alert" className="cc-error">{error} <button className="set-link" disabled={busy} onClick={() => void run(load)}>Try again</button></p>}
    {adding && settings && <RecipientSheet used={settings.recipients.map(row => row.phone)} onClose={() => setAdding(false)}
      onAdd={row => { setAdding(false); void persist({ ...settings, recipients: [...settings.recipients, row] }, `${row.name} saved`); }}/>}
  </div>;
}

function RecipientSheet({ used, onAdd, onClose }: { used: string[]; onAdd: (row: SummaryRecipient) => void; onClose: () => void }) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [error, setError] = useState('');
  const submit = () => {
    setError('');
    try {
      const clean = summaryPhone(phone);
      if (name.trim().length < 2) throw new Error('Enter the person’s name.');
      if (used.includes(clean)) throw new Error('That number is already on the list.');
      // The owner sends each message from their own WhatsApp, so there is no separate agreement to record.
      onAdd({ id: crypto.randomUUID(), name: name.trim(), phone: clean, consent: true });
    } catch (cause) { setError(messageOf(cause)); }
  };
  return <Sheet label="Add a number" onClose={onClose}>
    <h2>Add a number</h2>
    <Field label="Name" value={name} onChange={setName} maxLength={80}/>
    <Field label="WhatsApp number" value={phone} onChange={setPhone} maxLength={22} inputMode="tel" placeholder="+92"/>
    {error && <p role="alert" className="cc-error">{error}</p>}
    <button className="cc-primary" onClick={submit}>Save number</button>
    <button className="cc-outline" onClick={onClose}>Cancel</button>
  </Sheet>;
}
