'use client';

import { useCallback, useEffect, useState } from 'react';
import Sheet from '@/components/books/Sheet';
import { summaryPhone, type SummaryRecipient, type SummarySettings } from '@/core/pro-cloud';
import { proApi } from '@/lib/pro-client';
import { CARD, ErrorText, FIELD, Field, initials, LoadError, Locked, lockedReason, messageOf, OUTLINE, PageHeader, PRIMARY, useToast } from './ProUi';

const SECTIONS = [
  { key: 'sales', label: 'Sales and cash', detail: 'Net sales, cash and unpaid bills' },
  { key: 'tables', label: 'Games per table', detail: 'Games and sales by table' },
  { key: 'shifts', label: 'Staff shifts', detail: 'Cash by person' },
] as const;
type Preview = { text: string; sendAt: string; delivery: string };

function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (value: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)}
      className={`relative w-11 h-6 rounded-full shrink-0 transition-colors cursor-pointer ${checked ? 'bg-green' : 'bg-secondary border border-border'}`}>
      <span className={`absolute top-0.5 w-5 h-5 rounded-full bg-white transition-all ${checked ? 'left-[22px]' : 'left-0.5'}`}/>
    </button>
  );
}

/** The nightly WhatsApp summary, as on the phone: on or off, the time, who gets it and what it includes. */
export default function SummaryScreen() {
  const [settings, setSettings] = useState<SummarySettings | null>(null);
  const [saved, setSaved] = useState<SummarySettings | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [adding, setAdding] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [locked, setLocked] = useState<'pro' | 'connect' | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { show, toast } = useToast();

  const load = useCallback(async () => {
    setLoadError('');
    try {
      const result = await proApi<{ settings: SummarySettings }>('/api/owner/summary');
      setSettings(result.settings); setSaved(result.settings); setLocked(null);
    } catch (cause) { const reason = lockedReason(cause); if (reason) setLocked(reason); else setLoadError(messageOf(cause)); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  if (locked) return <div className="flex flex-col gap-3 max-w-[640px]"><PageHeader title="WhatsApp summary"/><Locked reason={locked} feature="The nightly summary"/></div>;
  if (loadError) return <LoadError message={loadError} onRetry={() => void load()}/>;
  if (!settings) return <div className="text-[13px] text-textSecondary p-4" role="status">Loading summary settings…</div>;

  const dirty = JSON.stringify(settings) !== JSON.stringify(saved);
  const run = async (task: () => Promise<void>) => {
    setBusy(true); setError('');
    try { await task(); } catch (cause) { setError(messageOf(cause)); }
    setBusy(false);
  };
  const save = () => run(async () => {
    const result = await proApi<{ settings: SummarySettings }>('/api/owner/summary', 'PUT', settings);
    setSettings(result.settings); setSaved(result.settings); show('Summary settings saved');
  });
  const loadPreview = () => run(async () => { setPreview(await proApi<Preview>('/api/owner/summary/preview')); });
  const test = () => run(async () => { await proApi('/api/owner/summary/test', 'POST'); show('Test recorded. No WhatsApp message was sent yet.'); });

  return (
    <div className="flex flex-col gap-3 max-w-[640px]">
      <PageHeader title="WhatsApp summary" note="A short message every night with the day's sales."/>
      <div className={`${CARD} p-0 overflow-hidden`}>
        <div className="flex items-center justify-between gap-3 px-4 py-3">
          <span><span className="block text-[14px]">Send every night</span><span className="block text-[12px] text-textSecondary">Uses the sales and shifts the phones uploaded</span></span>
          <Toggle label="Send every night" checked={settings.enabled} onChange={value => setSettings({ ...settings, enabled: value })}/>
        </div>
        <label className="flex items-center justify-between gap-3 px-4 py-3 border-t border-border">
          <span><span className="block text-[14px]">Send at</span><span className="block text-[12px] text-textSecondary">Karachi time</span></span>
          <input type="time" value={settings.sendAt} onChange={event => setSettings({ ...settings, sendAt: event.target.value })} className="h-10 px-2 rounded-md border border-border bg-secondary text-[14px] outline-none focus:border-green [color-scheme:dark]"/>
        </label>
      </div>

      <div className="text-[13px] font-semibold mt-2">Send to</div>
      <div className={`${CARD} p-0 overflow-hidden`}>
        {settings.recipients.map((row, index) => (
          <div key={row.id} className={`flex items-center gap-3 px-4 py-3 ${index ? 'border-t border-border' : ''}`}>
            <span className="w-9 h-9 rounded-full bg-secondary border border-border grid place-items-center text-[12px] font-semibold shrink-0" aria-hidden>{initials(row.name)}</span>
            <span className="flex-1 min-w-0"><span className="block text-[14px] truncate">{row.name}</span><span className="block text-[12px] text-textSecondary">{row.phone}{row.consent ? '' : ' · Agreement not confirmed'}</span></span>
            <button aria-label={`Remove ${row.name}`} onClick={() => setSettings({ ...settings, recipients: settings.recipients.filter(item => item.id !== row.id) })} className="text-[13px] text-red hover:underline cursor-pointer">Remove</button>
          </div>
        ))}
        <button disabled={settings.recipients.length >= 10} onClick={() => setAdding(true)} className={`w-full flex items-center justify-between px-4 py-3 text-left hover:bg-secondary cursor-pointer disabled:opacity-50 ${settings.recipients.length ? 'border-t border-border' : ''}`}>
          <span className="text-[14px]">{settings.recipients.length >= 10 ? 'Up to 10 numbers' : 'Add a number'}</span><span className="text-textTertiary" aria-hidden>›</span>
        </button>
      </div>

      <div className="text-[13px] font-semibold mt-2">Include</div>
      <div className={`${CARD} p-0 overflow-hidden`}>
        {SECTIONS.map((section, index) => (
          <div key={section.key} className={`flex items-center justify-between gap-3 px-4 py-3 ${index ? 'border-t border-border' : ''}`}>
            <span><span className="block text-[14px]">{section.label}</span><span className="block text-[12px] text-textSecondary">{section.detail}</span></span>
            <Toggle label={section.label} checked={settings[section.key]} onChange={value => setSettings({ ...settings, [section.key]: value })}/>
          </div>
        ))}
      </div>

      <p className="text-[12px] text-textSecondary">WhatsApp sending is not switched on yet. Your settings are saved and summaries are recorded each night.</p>
      {error && <ErrorText>{error}</ErrorText>}
      <button disabled={!dirty || busy} onClick={() => void save()} className={PRIMARY}>{busy ? 'Please wait…' : dirty ? 'Save settings' : 'Saved'}</button>
      <button disabled={dirty || busy} onClick={() => void loadPreview()} className={OUTLINE}>{dirty ? 'Save to see a preview' : 'See tonight’s message'}</button>

      {preview && (
        <Sheet label="Summary preview" onClose={busy ? () => {} : () => setPreview(null)}>
          <div className="text-[18px] font-bold mb-3">Tonight&apos;s message</div>
          <pre className="whitespace-pre-wrap font-sans text-[13px] bg-secondary border border-border rounded-lg p-3 mb-2">{preview.text}</pre>
          <p className="text-[12px] text-textSecondary mb-4">Scheduled for {preview.sendAt} Karachi time. WhatsApp sending is not switched on yet, so summaries and tests are recorded but not delivered.</p>
          {error && <ErrorText>{error}</ErrorText>}
          <button disabled={busy} onClick={() => void test()} className={`${PRIMARY} mb-2`}>{busy ? 'Running…' : 'Run a test for my number'}</button>
          <button disabled={busy} onClick={() => setPreview(null)} className={OUTLINE}>Close</button>
        </Sheet>
      )}
      {adding && <RecipientSheet used={settings.recipients.map(row => row.phone)} onClose={() => setAdding(false)}
        onAdd={row => { setSettings({ ...settings, recipients: [...settings.recipients, row] }); setAdding(false); }}/>}
      {toast}
    </div>
  );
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
      if (name.trim().length < 2) throw new Error('Enter the person’s name.');
      if (used.includes(clean)) throw new Error('That number is already on the list.');
      onAdd({ id: crypto.randomUUID(), name: name.trim(), phone: clean, consent });
    } catch (cause) { setError(messageOf(cause)); }
  };
  return (
    <Sheet label="Add a number" onClose={onClose}>
      <div className="text-[18px] font-bold mb-3">Add a number</div>
      <Field id="recipient-name" label="Name"><input id="recipient-name" value={name} maxLength={80} onChange={event => setName(event.target.value)} className={FIELD}/></Field>
      <Field id="recipient-phone" label="WhatsApp number" hint="For example 0300 1234567 or +92 300 1234567"><input id="recipient-phone" value={phone} maxLength={22} inputMode="tel" placeholder="+92" onChange={event => setPhone(event.target.value)} className={FIELD}/></Field>
      <label className="flex items-start gap-2 text-[13px] mb-3 cursor-pointer"><input type="checkbox" className="mt-0.5" checked={consent} onChange={event => setConsent(event.target.checked)}/> This person agreed to receive this club&apos;s nightly summary.</label>
      {error && <ErrorText>{error}</ErrorText>}
      <button onClick={submit} className={`${PRIMARY} mb-2`}>Add number</button>
      <button onClick={onClose} className={OUTLINE}>Cancel</button>
      <p className="text-[11px] text-textTertiary mt-3">Save settings afterwards to keep the new number.</p>
    </Sheet>
  );
}
