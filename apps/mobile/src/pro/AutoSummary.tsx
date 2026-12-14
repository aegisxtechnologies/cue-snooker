import { useEffect, useState } from 'react';
import { summaryPhone, type SummaryRecipient, type SummarySettings } from '../../../../src/core/pro-cloud';
import type { DurableClubRepository } from '../durable-club';
import { Chevron, Field, TopBar } from '../Settings';
import { Sheet } from '../TableSheets';
import { initialsOf, messageOf } from './ProUi';

const ROOT = '/settings/pro/summary';
const sections = [
  { key: 'sales', label: 'Sales and cash', detail: 'Net sales, cash and unpaid bills' },
  { key: 'tables', label: 'Games per table', detail: 'Games and sales by table' },
  { key: 'shifts', label: 'Staff shifts', detail: 'Cash by person' },
] as const;

export default function AutoSummary({ repository, preview, onNavigate, onToast }: {
  repository: DurableClubRepository; preview: boolean; onNavigate: (path: string) => void; onToast: (message: string) => void;
}) {
  const [settings, setSettings] = useState<SummarySettings | null>(null);
  const [saved, setSaved] = useState<SummarySettings | null>(null);
  const [message, setMessage] = useState<{ text: string; sendAt: string; delivery: string } | null>(null);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const status = repository.status();
  const connectedOwner = status.paired && status.currentStaff?.role === 'owner';
  const dirty = JSON.stringify(settings) !== JSON.stringify(saved);
  const run = async (action: () => Promise<void>) => {
    setBusy(true); setError('');
    try { await action(); } catch (cause) { setError(messageOf(cause)); }
    finally { setBusy(false); }
  };
  const load = async () => {
    const result = await repository.getSummary();
    setSaved(result.settings);
    setSettings(result.settings);
  };
  const loadPreview = async () => { setMessage(await repository.previewSummary()); };
  useEffect(() => {
    if (!connectedOwner) return;
    if (preview) void run(loadPreview);
    else if (!settings) void run(load);
  }, [repository, connectedOwner, preview]);

  if (!connectedOwner) return <div className="pg g16 has-bar">
    <TopBar title="WhatsApp summary" onBack={() => onNavigate('/settings')}/>
    <p className="pg-meta">Connect this club and sign in as the owner to set up daily summaries.</p>
    <button className="cc-primary" onClick={() => onNavigate('/settings/pro/sync')}>Devices and sync</button>
  </div>;

  if (preview) return <div className="pg g16 has-bar">
    <TopBar title="Preview" onBack={() => onNavigate(ROOT)}/>
    {message && <>
      <div className="bill-card pro-sync-card"><pre className="pro-summary-text">{message.text}</pre></div>
      <p className="pg-meta">Scheduled for {message.sendAt} Karachi time. The development provider records tests without sending messages.</p>
      <button className="cc-primary" disabled={busy} onClick={() => void run(async () => {
        await repository.testSummary();
        onToast('Test recorded for the owner');
      })}>Run an owner test</button>
    </>}
    {!message && <button className="cc-outline" disabled={busy} onClick={() => void run(loadPreview)}>{busy ? 'Loading…' : 'Load preview'}</button>}
    {error && <p role="alert" className="cc-error">{error}</p>}
  </div>;

  const toggle = (key: 'enabled' | 'sales' | 'tables' | 'shifts', value: boolean) =>
    setSettings(current => current ? { ...current, [key]: value } : current);
  const add = (recipient: SummaryRecipient) => {
    setSettings(current => current ? { ...current, recipients: [...current.recipients, recipient] } : current);
    setAdding(false);
  };
  return <div className="pg g16 has-bar">
    <TopBar title="WhatsApp summary" onBack={() => onNavigate('/settings')}/>
    {settings ? <>
      <div className="set-list">
        <label className="set-row"><span className="set-row-t"><span>Send every night</span><small>Use uploaded sales and shift data</small></span>
          <input className="pro-summary-toggle" type="checkbox" checked={settings.enabled} onChange={event => toggle('enabled', event.target.checked)}/>
        </label>
        <label className="set-row"><span className="set-row-t"><span>Send at</span><small>Karachi time</small></span>
          <input className="pro-summary-time" type="time" value={settings.sendAt} onChange={event => setSettings({ ...settings, sendAt: event.target.value })}/>
        </label>
      </div>
      <h2 className="set-h2">Send to</h2>
      <div className="set-list">
        {settings.recipients.map(row => <div className="set-row static" key={row.id}>
          <span className="cs-ava" aria-hidden>{initialsOf(row.name)}</span>
          <span className="set-row-t"><span>{row.name}</span><small>{row.phone}{row.consent ? '' : ' · Consent pending'}</small></span>
          <button className="set-link" aria-label={'Remove ' + row.name} onClick={() => setSettings({ ...settings, recipients: settings.recipients.filter(item => item.id !== row.id) })}>Remove</button>
        </div>)}
        <button className="set-row" disabled={settings.recipients.length >= 10} onClick={() => setAdding(true)}><span className="set-row-t">Add a number</span><Chevron/></button>
      </div>
      <h2 className="set-h2">Include</h2>
      <div className="set-list">{sections.map(section => <label className="set-row" key={section.key}>
        <span className="set-row-t"><span>{section.label}</span><small>{section.detail}</small></span>
        <input className="pro-summary-toggle" type="checkbox" checked={settings[section.key]} onChange={event => toggle(section.key, event.target.checked)}/>
      </label>)}</div>
      <p className="pg-meta">This build records scheduled summaries for testing. WhatsApp delivery requires a live provider.</p>
      <button className="cc-primary" disabled={!dirty || busy} onClick={() => void run(async () => {
        const result = await repository.updateSummary(settings); setSettings(result.settings); setSaved(result.settings); onToast('Summary settings saved');
      })}>{busy ? 'Saving…' : 'Save settings'}</button>
      <button className="cc-outline" disabled={dirty || busy} onClick={() => onNavigate(ROOT + '/preview')}>See a preview</button>
    </> : <button className="cc-outline" disabled={busy} onClick={() => void run(load)}>{busy ? 'Loading…' : 'Load settings'}</button>}
    {error && <p role="alert" className="cc-error">{error} {settings && <button className="set-link" disabled={busy} onClick={() => void run(load)}>Reload settings</button>}</p>}
    {adding && <RecipientSheet used={settings?.recipients.map(row => row.phone) ?? []} onAdd={add} onClose={() => setAdding(false)}/>}
  </div>;
}

function RecipientSheet({ used, onAdd, onClose }: { used: string[]; onAdd: (row: SummaryRecipient) => void; onClose: () => void }) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState('');
  const submit = () => {
    setError('');
    try {
      const clean = summaryPhone(phone);
      if (name.trim().length < 2) throw new Error('Enter the recipient’s name.');
      if (used.includes(clean)) throw new Error('That number is already on the list.');
      onAdd({ id: crypto.randomUUID(), name: name.trim(), phone: clean, consent });
    } catch (cause) { setError(messageOf(cause)); }
  };
  return <Sheet label="Add a number" onClose={onClose}>
    <h2>Add a number</h2>
    <Field label="Name" value={name} onChange={setName} maxLength={80}/>
    <Field label="WhatsApp number" value={phone} onChange={setPhone} maxLength={22} inputMode="tel" placeholder="+92"/>
    <label><input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)}/> This person agreed to receive this club’s nightly summary.</label>
    {error && <p role="alert" className="cc-error">{error}</p>}
    <button className="cc-primary" onClick={submit}>Add number</button>
    <button className="cc-outline" onClick={onClose}>Cancel</button>
  </Sheet>;
}
