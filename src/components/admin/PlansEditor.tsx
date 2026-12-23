'use client';
import { Fragment, useState } from 'react';
import { useRouter } from 'next/navigation';
import { IconCheck, IconMinus, IconShieldCheck } from '@tabler/icons-react';
import { FEATURE_ROWS, PLAN_LIMITS } from '@/core/admin-plans';
import type { PlanConfig } from '@/core/entitlements';

type Field = 'priceRs' | 'maxClubs' | 'maxDevices' | 'maxStaff' | 'trialDays';
type Draft = Record<Field, string> & { active: boolean };
const FIELDS: Field[] = ['maxClubs', 'maxDevices', 'maxStaff', 'trialDays'];
const PERIOD = { none: 'forever', month: 'per month', year: 'per year' } as const;

const toDraft = (plan: PlanConfig): Draft => ({ priceRs: String(plan.priceRs), maxClubs: String(plan.maxClubs), maxDevices: String(plan.maxDevices), maxStaff: String(plan.maxStaff), trialDays: String(plan.trialDays), active: plan.active });
const rupees = (value: number) => 'Rs ' + value.toLocaleString('en-US');

/** Plans and pricing. Free is fixed; the Pro plans' price, limits, trial length and sale status are edited here and saved together. */
export default function PlansEditor({ plans, subscribers }: { plans: PlanConfig[]; subscribers: Record<string, number> }) {
  const router = useRouter();
  const pro = plans.filter(plan => plan.key !== 'free');
  const free = plans.find(plan => plan.key === 'free');
  const [drafts, setDrafts] = useState<Record<string, Draft>>(() => Object.fromEntries(pro.map(plan => [plan.key, toDraft(plan)])));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');

  const changed = pro.some(plan => { const draft = drafts[plan.key], base = toDraft(plan); return (Object.keys(base) as (keyof Draft)[]).some(key => draft[key] !== base[key]); });
  const parsed = (draft: Draft, field: Field) => draft[field].trim() === '' ? NaN : Number(draft[field]);
  const valid = pro.every(plan => (Object.keys(PLAN_LIMITS) as Field[]).every(field => {
    const value = parsed(drafts[plan.key], field), { min, max } = PLAN_LIMITS[field];
    return Number.isInteger(value) && value >= min && value <= max;
  }));
  /** The sentence that explains why a number cannot be saved, or null when it is fine. Shown beside the field. */
  const problem = (draft: Draft, field: Field) => {
    const value = parsed(draft, field), { min, max, label } = PLAN_LIMITS[field];
    if (Number.isInteger(value) && value >= min && value <= max) return null;
    return `${label} must be a whole number from ${min.toLocaleString('en-US')} to ${max.toLocaleString('en-US')}.`;
  };
  const set = (key: string, patch: Partial<Draft>) => { setSaved(''); setDrafts(current => ({ ...current, [key]: { ...current[key], ...patch } })); };
  const discard = () => { setError(''); setSaved(''); setDrafts(Object.fromEntries(pro.map(plan => [plan.key, toDraft(plan)]))); };

  const monthly = pro.find(plan => plan.period === 'month'), yearly = pro.find(plan => plan.period === 'year');
  const monthsFree = monthly && yearly && monthly.priceRs > 0 && yearly.priceRs < monthly.priceRs * 12 ? Math.round((monthly.priceRs * 12 - yearly.priceRs) / monthly.priceRs) : 0;
  const badge = (plan: PlanConfig) => plan.period === 'year' && monthsFree > 0 ? `Save ${monthsFree} month${monthsFree === 1 ? '' : 's'}` : (subscribers[plan.key] ?? 0) + ' subscribed';

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true); setError(''); setSaved('');
    try {
      const response = await fetch('/api/admin/plans', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
        plans: pro.map(plan => { const draft = drafts[plan.key]; return { key: plan.key, active: draft.active, priceRs: parsed(draft, 'priceRs'), ...Object.fromEntries(FIELDS.map(field => [field, parsed(draft, field)])) }; }),
      }) });
      const result = (await response.json().catch(() => null)) as { error?: string; changed?: number } | null;
      if (!response.ok) throw new Error(result?.error ?? 'The plans were not saved.');
      setSaved(result?.changed ? 'Saved. New subscribers see these prices; current clubs keep theirs.' : 'Nothing changed.');
      router.refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'The plans were not saved.'); } finally { setBusy(false); }
  };

  const field = (key: string, name: Field, label: string) => {
    const message = problem(drafts[key], name);
    return <Fragment key={name}>
      <label className="admin-plan-row">
        <span>{label}</span>
        <input type="number" inputMode="numeric" min={PLAN_LIMITS[name].min} max={PLAN_LIMITS[name].max} step={1} value={drafts[key][name]}
          onChange={event => set(key, { [name]: event.target.value })} aria-invalid={!!message} aria-describedby={message ? `err-${key}-${name}` : undefined}/>
      </label>
      {message && <p id={`err-${key}-${name}`} className="admin-field-error" role="alert">{message}</p>}
    </Fragment>;
  };

  return <form onSubmit={save} noValidate>
    <header className="owner-heading"><div><h1>Plans and pricing</h1><p>Prices here are examples until you confirm them</p></div>
      <div className="owner-actions">
        <button type="button" className="owner-button" onClick={discard} disabled={busy || !changed}>Discard</button>
        <button type="submit" className="owner-button owner-primary" disabled={busy || !changed || !valid}><IconCheck size={18} aria-hidden="true"/>{busy ? 'Saving…' : 'Save changes'}</button>
      </div></header>
    {(error || saved) && <p role={error ? 'alert' : 'status'} className={error ? 'admin-error' : 'admin-preview'}>{error || saved}</p>}
    {changed && !valid && !error && <p className="admin-error">Save is off until the numbers marked in red are fixed.</p>}
    <div className="admin-plans">
      {free && <section className="owner-card admin-plan" aria-labelledby="plan-free">
        <div className="admin-plan-head"><h2 id="plan-free">{free.name}</h2><span className="admin-badge">Offline only</span></div>
        <p className="admin-plan-price">Rs 0 <small>forever</small></p>
        <div className="admin-plan-row"><span>Clubs</span><output>1</output></div>
        <div className="admin-plan-row"><span>Devices</span><output>1</output></div>
        <div className="admin-plan-row"><span>Staff</span><output>0</output></div>
      </section>}
      {pro.map(plan => <section key={plan.key} className={'owner-card admin-plan' + (drafts[plan.key].active ? '' : ' is-off')} aria-labelledby={'plan-' + plan.key}>
        <div className="admin-plan-head"><h2 id={'plan-' + plan.key}>{plan.name}</h2><span className="admin-badge is-green">{badge(plan)}</span></div>
        <label className="admin-plan-price"><span className="sr-only">{plan.name} price in rupees</span>
          <span aria-hidden="true">Rs</span><input type="number" inputMode="numeric" min={PLAN_LIMITS.priceRs.min} max={PLAN_LIMITS.priceRs.max} step={1}
            value={drafts[plan.key].priceRs} onChange={event => set(plan.key, { priceRs: event.target.value })} aria-invalid={!!problem(drafts[plan.key], 'priceRs')}
            aria-describedby={problem(drafts[plan.key], 'priceRs') ? `err-${plan.key}-priceRs` : undefined}/>
          <small>{PERIOD[plan.period]}</small></label>
        {problem(drafts[plan.key], 'priceRs') && <p id={`err-${plan.key}-priceRs`} className="admin-field-error" role="alert">{problem(drafts[plan.key], 'priceRs')}</p>}
        {FIELDS.map(name => field(plan.key, name, PLAN_LIMITS[name].label))}
        <label className="admin-plan-row admin-plan-sale"><span>On sale</span>
          <input type="checkbox" role="switch" className="admin-switch" checked={drafts[plan.key].active} onChange={event => set(plan.key, { active: event.target.checked })}/></label>
        <p className="admin-plan-note">{subscribers[plan.key] ?? 0} club{(subscribers[plan.key] ?? 0) === 1 ? '' : 's'} on this plan now{plan.priceRs !== Number(drafts[plan.key].priceRs) && !problem(drafts[plan.key], 'priceRs') ? ` · ${rupees(plan.priceRs)} becomes ${rupees(Number(drafts[plan.key].priceRs))} for new subscribers` : ''}</p>
      </section>)}
    </div>
    <div className="admin-grid-wide">
      <section className="owner-card" aria-labelledby="plan-features"><div className="owner-card-heading"><h2 id="plan-features">What each plan includes</h2><span>Set in the app, shown here for reference</span></div>
        <table className="owner-table admin-features"><thead><tr><th><span className="sr-only">Feature</span></th><th className="owner-align-end">Free</th><th className="owner-align-end">Pro</th></tr></thead>
          <tbody>{FEATURE_ROWS.map(row => <tr key={row.feature}><td>{row.label}</td>
            <td className="owner-align-end"><IconMinus size={18} aria-label="Not included"/></td><td className="owner-align-end admin-yes"><IconCheck size={18} aria-label="Included"/></td></tr>)}</tbody></table>
      </section>
      <section className="owner-card admin-note-card"><IconShieldCheck size={22} aria-hidden="true"/>
        <p>Price changes apply to new subscribers only. Current clubs keep the price they signed up at.</p></section>
    </div>
  </form>;
}
