'use client';

import { useCallback, useEffect, useState } from 'react';
import Sheet from '@/components/books/Sheet';
import { summaryPhone, type SummaryRecipient, type SummarySettings } from '@/core/pro-cloud';
import { whatsAppLink } from '@/core/web-books';
import { proApi } from '@/lib/pro-client';
import { CARD, ErrorText, FIELD, Field, initials, LoadError, Locked, lockedReason, messageOf, OUTLINE, PageHeader, PRIMARY, useToast } from './ProUi';

const SECTIONS = [
  { key: 'sales', label: 'Sales and cash', detail: 'Net sales, cash and unpaid bills' },
  { key: 'tables', label: 'Games per table', detail: 'Games and sales by table' },
  { key: 'shifts', label: 'Staff shifts', detail: 'Cash by person' },
] as const;
/** A chat with one number, with the message already typed. Numbers are saved as +92…, wa.me wants the digits only. */
const chatLink = (phone: string, text: string) => `https://wa.me/${phone.replace(/\D/g, '')}?text=${encodeURIComponent(text)}`;

function Toggle({ checked, onChange, label, disabled }: { checked: boolean; onChange: (value: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled} onClick={() => onChange(!checked)}
      className={`relative w-11 h-6 rounded-full shrink-0 transition-colors cursor-pointer disabled:opacity-50 ${checked ? 'bg-green' : 'bg-secondary border border-border'}`}>
      <span className={`absolute top-0.5 w-5 h-5 rounded-full bg-white transition-all ${checked ? 'left-[22px]' : 'left-0.5'}`}/>
    </button>
  );
}

/**
 * The WhatsApp summary, sent by hand: today's totals are written for you, and you open WhatsApp with the message ready and press Send.
 * Nothing is sent automatically, so there is no cost. The numbers and what to include are saved for next time.
 */
export default function SummaryScreen() {
  const [settings, setSettings] = useState<SummarySettings | null>(null);
  const [text, setText] = useState('');
  const [adding, setAdding] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [locked, setLocked] = useState<'pro' | 'connect' | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { show, toast } = useToast();

  const loadText = useCallback(async () => { setText((await proApi<{ text: string }>('/api/owner/summary/preview')).text); }, []);
  const load = useCallback(async () => {
    setLoadError('');
    try {
      const result = await proApi<{ settings: SummarySettings }>('/api/owner/summary');
      setSettings(result.settings); setLocked(null);
      await loadText();
    } catch (cause) { const reason = lockedReason(cause); if (reason) setLocked(reason); else setLoadError(messageOf(cause)); }
  }, [loadText]);
  useEffect(() => { void load(); }, [load]);

  if (locked) return <div className="flex flex-col gap-3 max-w-[640px]"><PageHeader title="WhatsApp summary"/><Locked reason={locked} feature="The WhatsApp summary"/></div>;
  if (loadError) return <LoadError message={loadError} onRetry={() => void load()}/>;
  if (!settings) return <div className="text-[13px] text-textSecondary p-4" role="status">Loading today’s summary…</div>;

  // Every change is saved at once, with nightly sending off (it is sent by hand now), and the message is written again.
  const persist = async (next: SummarySettings, done?: string) => {
    setBusy(true); setError('');
    try {
      const result = await proApi<{ settings: SummarySettings }>('/api/owner/summary', 'PUT', { ...next, enabled: false });
      setSettings(result.settings);
      await loadText();
      if (done) show(done);
    } catch (cause) { setError(messageOf(cause)); }
    setBusy(false);
  };
  const refresh = async () => { setBusy(true); setError(''); try { await loadText(); } catch (cause) { setError(messageOf(cause)); } setBusy(false); };
  const copy = async () => { try { await navigator.clipboard.writeText(text); show('Message copied'); } catch { show('Could not copy. Select the text and copy it yourself.'); } };

  return (
    <div className="flex flex-col gap-3 max-w-[640px]">
      <PageHeader title="WhatsApp summary" note="Today’s totals, written for you. Open WhatsApp and press Send. Free, nothing is sent automatically."/>

      <div className={CARD}>
        <div className="flex items-center justify-between gap-3 mb-2">
          <div className="text-[14px] font-semibold">Today’s message</div>
          <button disabled={busy} onClick={() => void refresh()} className="text-[12px] px-3 py-1.5 rounded-md border border-border text-textSecondary hover:bg-secondary disabled:opacity-50">{busy ? 'Updating…' : 'Refresh'}</button>
        </div>
        <pre className="whitespace-pre-wrap font-sans text-[13px] bg-secondary border border-border rounded-lg p-3 mb-3 max-h-[320px] overflow-y-auto">{text || 'Nothing to show yet.'}</pre>
        <div className="flex gap-2">
          <a href={whatsAppLink(text)} target="_blank" rel="noopener noreferrer" className="flex-1 h-11 rounded-md bg-[#25D366] text-[#0A0A0A] text-[14px] font-semibold flex items-center justify-center">Share on WhatsApp</a>
          <button onClick={() => void copy()} className="h-11 px-4 rounded-md border border-border text-[13px] text-textPrimary hover:bg-secondary">Copy text</button>
        </div>
      </div>

      <div className="text-[13px] font-semibold mt-2">Send to</div>
      <div className={`${CARD} p-0 overflow-hidden`}>
        {settings.recipients.map((row, index) => (
          <div key={row.id} className={`flex items-center gap-3 px-4 py-3 ${index ? 'border-t border-border' : ''}`}>
            <span className="w-9 h-9 rounded-full bg-secondary border border-border grid place-items-center text-[12px] font-semibold shrink-0" aria-hidden>{initials(row.name)}</span>
            <span className="flex-1 min-w-0"><span className="block text-[14px] truncate">{row.name}</span><span className="block text-[12px] text-textSecondary">{row.phone}</span></span>
            <a href={chatLink(row.phone, text)} target="_blank" rel="noopener noreferrer" className="h-9 px-3 rounded-md bg-[#25D366] text-[#0A0A0A] text-[13px] font-semibold flex items-center">Send</a>
            <button disabled={busy} aria-label={`Remove ${row.name}`} onClick={() => void persist({ ...settings, recipients: settings.recipients.filter(item => item.id !== row.id) }, `${row.name} removed`)} className="text-[13px] text-red hover:underline cursor-pointer disabled:opacity-50">Remove</button>
          </div>
        ))}
        <button disabled={busy || settings.recipients.length >= 10} onClick={() => setAdding(true)} className={`w-full flex items-center justify-between px-4 py-3 text-left hover:bg-secondary cursor-pointer disabled:opacity-50 ${settings.recipients.length ? 'border-t border-border' : ''}`}>
          <span className="text-[14px]">{settings.recipients.length >= 10 ? 'Up to 10 numbers' : 'Add a number'}</span><span className="text-textTertiary" aria-hidden>›</span>
        </button>
      </div>
      <p className="text-[12px] text-textSecondary -mt-1">Save the people you send it to most, such as a partner or manager. Send opens a chat with them and the message ready.</p>

      <div className="text-[13px] font-semibold mt-2">Include</div>
      <div className={`${CARD} p-0 overflow-hidden`}>
        {SECTIONS.map((section, index) => (
          <div key={section.key} className={`flex items-center justify-between gap-3 px-4 py-3 ${index ? 'border-t border-border' : ''}`}>
            <span><span className="block text-[14px]">{section.label}</span><span className="block text-[12px] text-textSecondary">{section.detail}</span></span>
            <Toggle label={section.label} disabled={busy} checked={settings[section.key]} onChange={value => void persist({ ...settings, [section.key]: value })}/>
          </div>
        ))}
      </div>
      {error && <ErrorText>{error}</ErrorText>}

      {adding && <RecipientSheet used={settings.recipients.map(row => row.phone)} onClose={() => setAdding(false)}
        onAdd={row => { setAdding(false); void persist({ ...settings, recipients: [...settings.recipients, row] }, `${row.name} saved`); }}/>}
      {toast}
    </div>
  );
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
      // You send each message yourself, from your own WhatsApp, so there is no separate agreement to record.
      onAdd({ id: crypto.randomUUID(), name: name.trim(), phone: clean, consent: true });
    } catch (cause) { setError(messageOf(cause)); }
  };
  return (
    <Sheet label="Add a number" onClose={onClose}>
      <div className="text-[18px] font-bold mb-3">Add a number</div>
      <Field id="recipient-name" label="Name"><input id="recipient-name" value={name} maxLength={80} onChange={event => setName(event.target.value)} className={FIELD}/></Field>
      <Field id="recipient-phone" label="WhatsApp number" hint="For example 0300 1234567 or +92 300 1234567"><input id="recipient-phone" value={phone} maxLength={22} inputMode="tel" placeholder="+92" onChange={event => setPhone(event.target.value)} className={FIELD}/></Field>
      {error && <ErrorText>{error}</ErrorText>}
      <button onClick={submit} className={`${PRIMARY} mb-2`}>Save number</button>
      <button onClick={onClose} className={OUTLINE}>Cancel</button>
    </Sheet>
  );
}
