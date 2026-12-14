'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { SWITCHES, type SwitchKey } from '@/core/admin-settings';

/** Platform switches. Each change is saved at once (after the server accepts it) and written to the audit log. */
export default function SettingsSwitches({ initial }: { initial: Record<SwitchKey, boolean> }) {
  const router = useRouter();
  const [state, setState] = useState(initial);
  const [busy, setBusy] = useState<SwitchKey | null>(null);
  const [error, setError] = useState('');

  const toggle = async (key: SwitchKey, enabled: boolean) => {
    setBusy(key); setError('');
    try {
      const response = await fetch('/api/admin/settings/switches', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key, enabled }) });
      const result = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) throw new Error(result?.error ?? 'The switch was not saved.');
      setState(current => ({ ...current, [key]: enabled }));
      router.refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'The switch was not saved.'); } finally { setBusy(null); }
  };

  return <>
    {error && <p role="alert" className="admin-error admin-pad">{error}</p>}
    <ul className="admin-switches">{SWITCHES.map(item => <li key={item.key}>
      <span><strong id={'switch-' + item.key}>{item.label}</strong><small>{item.hint}</small>
        {item.key === 'manualPayments' && <Link className="admin-link" href="/admin/settings/payments">Edit payment details</Link>}</span>
      <input type="checkbox" role="switch" className="admin-switch" aria-labelledby={'switch-' + item.key} checked={state[item.key]} disabled={busy !== null}
        onChange={event => toggle(item.key, event.target.checked)}/>
    </li>)}</ul>
  </>;
}
