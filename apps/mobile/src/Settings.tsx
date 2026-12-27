import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { GAME_DURATIONS, GAME_TYPES } from '../../../src/lib/constants';
import type { ClubRepository, ClubSnapshot, ClubTable } from './club-repository';
import { changeAccountPassword, DEFAULT_SERVER_URL, MIN_PASSWORD } from './club-signup';
import type { LocalAccount } from './durable-club';
import { DEV_TOOLS } from './pro-gate';
import SupportScreen from './SupportScreen';
import { setSharing, sharingOn } from './share-usage';
import { rupees } from './TableBoard';
import { Sheet } from './TableSheets';

type Rates = Record<string, number>;
const GREEN = '#2FCB5E';
const MAX_NAME = 100, MAX_RATE = 1000000, MAX_TABLES = 100;
const LOCKED = 'Stop the running tables first. Settings can’t change while a game is running.';

export const Icon = ({ size = 22, color, children }: { size?: number; color?: string; children: ReactNode }) =>
  <svg style={{ flex: 'none' }} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color ?? 'currentColor'} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>;
export const Chevron = () => <Icon size={18} color="#A0A0A0"><path d="M9 6l6 6-6 6"/></Icon>;
const Lock = ({ size = 18 }: { size?: number }) => <Icon size={size} color="#A0A0A0"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></Icon>;
const CopyIcon = ({ color = GREEN }: { color?: string }) => <Icon size={20} color={color}><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/></Icon>;

const initials = (name: string) => (name.trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('') || 'C').toUpperCase();
const minutes = (seconds: number) => Math.round(seconds / 60);
const digits = (value: string) => value.replace(/\D/g, '').slice(0, 7);
const toRate = (value: string) => /^\d{1,7}$/.test(value.trim()) ? Number(value) : NaN;
const rateOk = (n: number) => Number.isSafeInteger(n) && n >= 0 && n <= MAX_RATE;
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const rateRange = (t: ClubTable) => {
  const values = GAME_TYPES.map(g => t.rates[g] ?? 0), lo = Math.min(...values), hi = Math.max(...values);
  return lo === hi ? `${rupees(lo)} per game` : `${rupees(lo)} to ${hi.toLocaleString('en-US')} per game`;
};
const friendly = (cause: unknown) => {
  const text = cause instanceof Error ? cause.message : '';
  if (/stop (all )?(demo )?sessions/i.test(text)) return LOCKED;
  return text || 'Could not save. Try again.';
};

export function TopBar({ title, onBack }: { title: string; onBack: () => void }) {
  return <div className="bill-bar">
    <button className="bill-back" aria-label="Back" onClick={onBack}><Icon size={24}><path d="M15 6l-6 6 6 6"/></Icon></button>
    <div className="bill-bar-title">{title}</div>
  </div>;
}

function SaveBar({ label, busy, disabled, error, onSave }: { label: string; busy: boolean; disabled?: boolean; error?: string; onSave: () => void }) {
  return <div className="set-savebar">
    {error && <p role="alert" className="cc-error">{error}</p>}
    <button className="cc-primary" disabled={busy || disabled} onClick={onSave}>{busy ? 'Saving…' : label}</button>
  </div>;
}

export function Field({ label, value, onChange, hint, readOnly, maxLength, autoComplete, type, placeholder, inputMode }: {
  label: string; value: string; onChange?: (v: string) => void; hint?: string; readOnly?: boolean; maxLength?: number;
  autoComplete?: string; type?: string; placeholder?: string; inputMode?: 'numeric' | 'text' | 'email' | 'tel';
}) {
  return <label className="cc-field">{label}
    <span className={'cc-field-box' + (readOnly ? ' ro' : '')}>
      <input aria-label={label} type={type ?? 'text'} value={value} readOnly={readOnly} maxLength={maxLength} placeholder={placeholder} inputMode={inputMode}
        autoComplete={autoComplete ?? 'off'} autoCapitalize={type === 'password' ? 'none' : undefined} spellCheck={false}
        onChange={e => onChange?.(e.target.value)}/>
      {readOnly && <Lock/>}
    </span>
    {hint && <span className="set-hint">{hint}</span>}
  </label>;
}

function RateField({ label, sub, value, onChange }: { label: string; sub: string; value: string; onChange: (v: string) => void }) {
  return <label className="set-rate"><span className="set-rate-t"><span>{label}</span><small>{sub}</small></span>
    <span className="set-rate-box">Rs<input aria-label={`${label} rate`} inputMode="numeric" autoComplete="off" value={value} onChange={e => onChange(digits(e.target.value))}/></span></label>;
}

interface Props {
  data: ClubSnapshot; account: LocalAccount; repository: ClubRepository; sub: string[];
  onNavigate: (path: string) => void; onRefresh: () => Promise<void>; onToast: (message: string) => void;
  onSaveProfile: (profile: { clubName: string; city: string; address: string }) => Promise<void>; onSignOut: () => Promise<void>;
  /** Pro phones: the plan pill reads Pro and the promo card is hidden. Free phones leave both unset. */
  proActive?: boolean;
  /** Development builds only: makes the Free "CueCloud Pro" card open the upgrade screen. Never set in release. */
  onOpenPro?: () => void;
  onOpenCloud?: () => void;
  onOpenBilling?: () => void;
  /** Opens the first-time tour again. The only way back to it once it has been closed. */
  onShowGuide?: () => void;
}

/** Settings tab and everything under it. One component so the Undo toast survives moving between screens. */
export default function SettingsScreens(props: Props) {
  const { data, repository, sub, onRefresh } = props;
  const [undo, setUndo] = useState<{ text: string; tables: ClubTable[] } | null>(null);
  const [undoError, setUndoError] = useState('');
  useEffect(() => { if (!undo) return; const id = window.setTimeout(() => setUndo(null), 9000); return () => window.clearTimeout(id); }, [undo]);
  const locked = data.sessions.length > 0;
  const save = async (tables: ClubTable[], durations: Record<string, number> = data.durations) => { await repository.saveSettings(tables, durations); setUndo(null); await onRefresh(); };
  const offerUndo = (text: string, previous: ClubTable[]) => { setUndoError(''); setUndo({ text, tables: previous }); };
  const runUndo = async () => {
    if (!undo) return;
    try { await save(undo.tables); setUndo(null); props.onToast('Change undone'); }
    catch (cause) { setUndoError(friendly(cause)); }
  };
  const [area, a] = sub;
  const ctx = { ...props, locked, save, offerUndo };
  let screen: ReactNode;
  if (!area || area === 'club') screen = <Home {...ctx}/>;
  else if (area === 'profile') screen = <Profile {...ctx}/>;
  else if (area === 'tables' && a === 'new') screen = <AddTable {...ctx}/>;
  else if (area === 'tables' && a) screen = <EditTable key={a} {...ctx} tableId={a}/>;
  else if (area === 'tables') screen = <TablesList {...ctx}/>;
  else if (area === 'rates') screen = <RatesScreen {...ctx}/>;
  else if (area === 'durations') screen = <Durations {...ctx}/>;
  else if (area === 'account' && a === 'password') screen = <ChangePassword {...ctx}/>;
  else if (area === 'account' && a === 'support') screen = <SupportScreen email={props.account.email} onBack={() => props.onNavigate('/settings/account')}/>;
  else if (area === 'account') screen = <Account {...ctx}/>;
  else screen = <Home {...ctx}/>;
  return <>{screen}{undo && <div className="rp-toast" role="status"><span>{undoError || undo.text}</span><button onClick={() => void runUndo()}>Undo</button></div>}</>;
}

type Ctx = Props & { locked: boolean; save: (tables: ClubTable[], durations?: Record<string, number>) => Promise<void>; offerUndo: (text: string, previous: ClubTable[]) => void };

function Home({ data, account, onNavigate, proActive, onOpenPro, onOpenCloud, onOpenBilling, onShowGuide }: Ctx) {
  const row = (path: string, icon: ReactNode, title: string, sub: string) =>
    <button className="set-row" onClick={() => onNavigate(path)}>{icon}<span className="set-row-t"><span>{title}</span><small>{sub}</small></span><Chevron/></button>;
  const durations = GAME_TYPES.map(g => minutes(data.durations[g] ?? GAME_DURATIONS[g])).join(' · ') + ' min';
  return <div className="pg g14" role="region" aria-label="Settings">
    {proActive ? <TopBar title="Club settings" onBack={() => onNavigate('/settings')}/> : <h1 className="set-h1">Settings</h1>}
    <div className="bill-card set-who">
      <span className="set-avatar" aria-hidden>{initials(account.clubName)}</span>
      <div className="set-who-t"><div className="set-name">{account.clubName}</div><div className="pg-meta">{account.email}</div></div>
      <span className={'set-pill' + (proActive ? ' pro' : '')}>{proActive ? 'Pro' : 'Free'}</span>
    </div>
    <div className="set-list">
      {row('/settings/profile', <Icon color="#A0A0A0"><rect x="4" y="3" width="16" height="18" rx="1"/><path d="M9 21v-4h6v4M8 8h2M14 8h2M8 12h2M14 12h2"/></Icon>, 'Club profile', 'Name, address and city')}
      {row('/settings/tables', <Icon color="#A0A0A0"><rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="3.5" cy="6.5" r="1"/><circle cx="20.5" cy="6.5" r="1"/></Icon>, 'Tables', `${plural(data.tables.length, 'table')} · add, rename or remove`)}
      {row('/settings/rates', <Icon color="#A0A0A0"><rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="3"/></Icon>, 'Rates', 'Rs per game, for each table')}
      {row('/settings/durations', <Icon color="#A0A0A0"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></Icon>, 'Game durations', durations)}
      {row('/settings/account', <Icon color="#A0A0A0"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></Icon>, 'Account', account.email)}
      {onShowGuide && <button className="set-row" onClick={onShowGuide}><Icon color="#A0A0A0"><circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 1-1 1.7M12 17h.01"/></Icon><span className="set-row-t"><span>App guide</span><small>A quick tour of the app</small></span><Chevron/></button>}
    </div>
    {!proActive && (onOpenCloud || onOpenBilling) && <div className="set-list">
      {onOpenCloud && <button className="set-row" onClick={onOpenCloud}><span className="set-row-t">Connect to an existing Pro club</span><Chevron/></button>}
      {onOpenBilling && <button className="set-row" onClick={onOpenBilling}><span className="set-row-t">Plan and billing</span><Chevron/></button>}
    </div>}
    {!proActive && <div className="set-pro" {...(onOpenPro ? { role: 'button', tabIndex: 0, onClick: onOpenPro, onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter') onOpenPro(); } } : {})}>
      <div className="set-pro-top"><span><Icon size={20} color="#F2C14E"><path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/></Icon>CueCloud Pro</span>{onOpenPro && <span className="set-pro-soon">{DEV_TOOLS ? 'Dev preview' : 'Upgrade'}</span>}</div>
      <div className="set-pro-li"><Icon size={18} color={GREEN}><rect x="4" y="3" width="16" height="18" rx="1"/><path d="M9 21v-4h6v4M8 8h2M14 8h2M8 12h2M14 12h2"/></Icon>Several clubs in one account</div>
      <div className="set-pro-li"><Icon size={18} color={GREEN}><path d="M7 18a5 5 0 0 1-.5-10A6 6 0 0 1 18 9a4.5 4.5 0 0 1-.5 9z"/></Icon>Sync between phones and tablets</div>
      <div className="set-pro-li"><Icon size={18} color={GREEN}><circle cx="9" cy="8" r="3.5"/><path d="M2 20a7 7 0 0 1 14 0M16 4.5a3.5 3.5 0 0 1 0 7M18 20a7 7 0 0 0-3-5.7"/></Icon>Staff accounts with roles</div>
    </div>}
  </div>;
}

function Profile({ account, onSaveProfile, onNavigate, onToast }: Ctx) {
  const [name, setName] = useState(account.clubName);
  const [address, setAddress] = useState(account.address ?? '');
  const [city, setCity] = useState(account.city);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async () => {
    if (name.trim().length < 2) { setError('Enter your club name (at least 2 characters).'); return; }
    setBusy(true); setError('');
    try { await onSaveProfile({ clubName: name, city, address }); onToast('Club profile saved'); onNavigate('/settings'); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not save. Try again.'); setBusy(false); }
  };
  return <div className="pg g16 has-bar" role="region" aria-label="Club profile">
    <TopBar title="Club profile" onBack={() => onNavigate('/settings')}/>
    <div className="set-intro"><span className="set-avatar lg" aria-hidden>{initials(name)}</span><div className="set-note">This name appears on reports and on the WhatsApp summaries you share.</div></div>
    <Field label="Club name" value={name} onChange={setName} maxLength={80} autoComplete="organization"/>
    <Field label="Address (optional)" value={address} onChange={setAddress} maxLength={160} autoComplete="street-address"/>
    <Field label="City" value={city} onChange={setCity} maxLength={60} autoComplete="address-level2"/>
    <h2 className="set-h2">Fixed for this club</h2>
    <Field label="Currency" value="PKR (Rs)" readOnly/>
    <Field label="Timezone" value="Asia/Karachi" readOnly/>
    <SaveBar label="Save changes" busy={busy} error={error} onSave={() => void submit()}/>
  </div>;
}

function LockNote({ locked }: { locked: boolean }) {
  return locked ? <div className="set-lock" role="note">{LOCKED}</div> : null;
}

function TablesList({ data, locked, save, onNavigate, onToast }: Ctx) {
  const tables = data.tables;
  const [order, setOrder] = useState<string[] | null>(null);
  const [drag, setDrag] = useState<{ id: string; y: number; index: number; dy: number; rowH: number } | null>(null);
  const [error, setError] = useState('');
  const ids = order ?? tables.map(t => t.id);
  const byId = new Map(tables.map(t => [t.id, t]));
  const running = new Set(data.sessions.map(s => s.tableId));

  const commit = async (next: string[]) => {
    if (next.join() === tables.map(t => t.id).join()) return;
    try { await save(next.map(id => byId.get(id)!)); onToast('Table order saved'); setError(''); }
    catch (cause) { setError(friendly(cause)); }
  };
  const begin = (event: ReactPointerEvent<HTMLButtonElement>, id: string) => {
    if (locked) return;
    const row = event.currentTarget.closest('.tl-row') as HTMLElement;
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* pointer already gone; the drag simply ends on pointerup */ }
    const all = tables.map(t => t.id);
    setOrder(all); setDrag({ id, y: event.clientY, index: all.indexOf(id), dy: 0, rowH: row.offsetHeight });
  };
  const move = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (!drag || !order) return;
    const dy = event.clientY - drag.y;
    const target = Math.max(0, Math.min(order.length - 1, Math.round(drag.index + dy / drag.rowH)));
    const current = order.indexOf(drag.id);
    if (target !== current) { const next = order.filter(id => id !== drag.id); next.splice(target, 0, drag.id); setOrder(next); }
    setDrag({ ...drag, dy });
  };
  const end = async () => {
    const finished = order;
    setDrag(null);
    if (finished) await commit(finished);
    setOrder(null);
  };
  const key = async (event: React.KeyboardEvent<HTMLButtonElement>, id: string) => {
    if (locked || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return;
    event.preventDefault();
    const all = tables.map(t => t.id), at = all.indexOf(id), to = at + (event.key === 'ArrowUp' ? -1 : 1);
    if (to < 0 || to >= all.length) return;
    all.splice(at, 1); all.splice(to, 0, id);
    await commit(all);
  };

  return <div className="pg g16" role="region" aria-label="Tables">
    <TopBar title="Tables" onBack={() => onNavigate('/settings')}/>
    <div className="set-note">Drag to reorder how tables appear on the board. Tap a table to rename it or change its rates.</div>
    <LockNote locked={locked}/>
    {error && <p role="alert" className="cc-error">{error}</p>}
    {tables.length === 0 && <div className="set-note">No tables yet. Add your first table to start.</div>}
    <div className="tl-list">
      {ids.map(id => {
        const t = byId.get(id)!, isRunning = running.has(id), dragging = drag?.id === id;
        const shift = dragging ? drag!.dy - (ids.indexOf(id) - drag!.index) * drag!.rowH : 0;
        return <div key={id} className={'tl-row' + (dragging ? ' dragging' : '')} style={dragging ? { transform: `translateY(${shift}px)` } : undefined}>
          <button className="tl-grip" aria-label={`Reorder ${t.name}`} disabled={locked}
            onPointerDown={e => begin(e, id)} onPointerMove={move} onPointerUp={() => void end()} onPointerCancel={() => void end()} onKeyDown={e => void key(e, id)}>
            <Icon color="#A0A0A0"><circle cx="9" cy="6" r="1.2"/><circle cx="15" cy="6" r="1.2"/><circle cx="9" cy="12" r="1.2"/><circle cx="15" cy="12" r="1.2"/><circle cx="9" cy="18" r="1.2"/><circle cx="15" cy="18" r="1.2"/></Icon>
          </button>
          <button className="tl-open" onClick={() => onNavigate('/settings/tables/' + id)}>
            <span className="tl-t"><span>{t.name}</span><small>{rateRange(t)}</small></span>
            <span className={'tl-st' + (isRunning ? ' on' : '')}><i/>{isRunning ? 'Running' : 'Idle'}</span>
            <Chevron/>
          </button>
        </div>;
      })}
    </div>
    <button className="set-fab" disabled={locked || tables.length >= MAX_TABLES} onClick={() => onNavigate('/settings/tables/new')}><Icon color="#0A0A0A"><path d="M12 5v14M5 12h14"/></Icon>Add table</button>
  </div>;
}

/** Shows what a table would copy: "6 Ball Rs 100 · 10 Ball Rs 150 ...". */
const ratesLine = (t: ClubTable) => GAME_TYPES.map(g => `${g} ${rupees(t.rates[g] ?? 0)}`).join(' · ');

function AddTable({ data, locked, save, offerUndo, onNavigate }: Ctx) {
  const tables = data.tables;
  const nextName = () => { let n = tables.length + 1; while (tables.some(t => t.name === 'Table ' + n)) n++; return 'Table ' + n; };
  const [name, setName] = useState(nextName);
  const [mode, setMode] = useState<'first' | 'other' | 'zero'>(tables.length ? 'first' : 'zero');
  const [from, setFrom] = useState(tables[1]?.id ?? tables[0]?.id ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const source = mode === 'first' ? tables[0] : mode === 'other' ? tables.find(t => t.id === from) : undefined;
  const submit = async () => {
    const clean = name.trim();
    if (!clean) { setError('Enter a table name.'); return; }
    if (clean.length > MAX_NAME) { setError(`Use ${MAX_NAME} characters or fewer.`); return; }
    const rates: Rates = {}; for (const g of GAME_TYPES) rates[g] = source?.rates[g] ?? 0;
    const created: ClubTable = { id: crypto.randomUUID(), name: clean, rates };
    setBusy(true); setError('');
    try {
      await save([...tables, created]);
      offerUndo(`${clean} added`, tables);
      onNavigate(mode === 'zero' ? '/settings/tables/' + created.id : '/settings/tables');
    } catch (cause) { setError(friendly(cause)); setBusy(false); }
  };
  const option = (id: typeof mode, title: string, sub: string, show = true) => show && <button key={id} className={'ad-opt' + (mode === id ? ' on' : '')} role="radio" aria-checked={mode === id} onClick={() => setMode(id)}>
    <span className="cc-radio">{mode === id && <span/>}</span><span className="ad-opt-t"><span>{title}</span><small>{sub}</small></span></button>;
  return <div className="pg g16 has-bar" role="region" aria-label="Add table">
    <TopBar title="Add table" onBack={() => onNavigate('/settings/tables')}/>
    <Field label="Table name" value={name} onChange={setName} maxLength={MAX_NAME} hint="Shown on the Live tables board"/>
    <LockNote locked={locked}/>
    <div className="ad-group" role="radiogroup" aria-label="Starting rates">
      <h2 className="set-h2">Starting rates</h2>
      {option('first', `Copy from ${tables[0]?.name ?? ''}`, tables[0] ? ratesLine(tables[0]) : '', tables.length > 0)}
      {option('other', 'Copy from another table', 'Choose which table to copy', tables.length > 1)}
      {mode === 'other' && tables.length > 1 && <div className="ad-pick" role="radiogroup" aria-label="Copy from">
        {tables.map(t => <button key={t.id} className={'ad-pick-i' + (from === t.id ? ' on' : '')} role="radio" aria-checked={from === t.id} onClick={() => setFrom(t.id)}><span>{t.name}</span><small>{ratesLine(t)}</small></button>)}
      </div>}
      {option('zero', 'Start from zero', 'Enter each rate yourself')}
    </div>
    <div className="pg-meta">You can change the name and rates any time. A new table starts idle.</div>
    <SaveBar label="Add table" busy={busy} disabled={locked} error={error} onSave={() => void submit()}/>
  </div>;
}

function EditTable({ data, tableId, locked, save, offerUndo, onNavigate, onToast }: Ctx & { tableId: string }) {
  const table = data.tables.find(t => t.id === tableId);
  const [name, setName] = useState(table?.name ?? '');
  const [rates, setRates] = useState<Record<string, string>>(() => Object.fromEntries(GAME_TYPES.map(g => [g, String(table?.rates[g] ?? 0)])));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copy, setCopy] = useState(false);
  const [remove, setRemove] = useState(false);
  if (!table) return <div className="pg g16"><TopBar title="Edit table" onBack={() => onNavigate('/settings/tables')}/><p className="pg-meta">This table no longer exists.</p></div>;
  const others = data.tables.filter(t => t.id !== tableId);
  const submit = async () => {
    const clean = name.trim();
    if (!clean) { setError('Enter a table name.'); return; }
    if (clean.length > MAX_NAME) { setError(`Use ${MAX_NAME} characters or fewer.`); return; }
    const next: Rates = {};
    for (const g of GAME_TYPES) { const n = toRate(rates[g]); if (!rateOk(n)) { setError(`Enter a whole rate from 0 to 1,000,000 for ${g}.`); return; } next[g] = n; }
    setBusy(true); setError('');
    try { await save(data.tables.map(t => t.id === tableId ? { ...t, name: clean, rates: next } : t)); onToast('Table saved'); onNavigate('/settings/tables'); }
    catch (cause) { setError(friendly(cause)); setBusy(false); }
  };
  const removeIt = async () => {
    setBusy(true); setError('');
    try { await save(data.tables.filter(t => t.id !== tableId)); offerUndo(`${table.name} removed`, data.tables); onNavigate('/settings/tables'); }
    catch (cause) { setError(friendly(cause)); setBusy(false); }
  };
  return <div className="pg g16 has-bar" role="region" aria-label="Edit table">
    <TopBar title="Edit table" onBack={() => onNavigate('/settings/tables')}/>
    <Field label="Table name" value={name} onChange={setName} maxLength={MAX_NAME}/>
    <LockNote locked={locked}/>
    <div className="set-rates">
      <h2 className="set-h2">Rate per game</h2>
      {GAME_TYPES.map(g => <RateField key={g} label={g} sub={`${minutes(data.durations[g] ?? GAME_DURATIONS[g])} min`} value={rates[g]} onChange={v => setRates({ ...rates, [g]: v })}/>)}
    </div>
    {others.length > 0 && <button className="set-link" onClick={() => setCopy(true)}><CopyIcon/>Copy rates from another table</button>}
    <button className="set-link danger" disabled={locked} onClick={() => { setError(''); setRemove(true); }}><Icon size={20} color="#F0846C"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></Icon>Remove this table</button>
    <SaveBar label="Save changes" busy={busy} disabled={locked} error={remove ? '' : error} onSave={() => void submit()}/>
    {copy && <Sheet label="Copy rates" onClose={() => setCopy(false)}>
      <div className="cc-row"><div><h2>Copy rates from</h2><div className="cc-sub">Fills the four rates above. Nothing is saved until you save.</div></div><button className="cc-cancel" onClick={() => setCopy(false)}>Cancel</button></div>
      <div className="ad-pick">{others.map(t => <button key={t.id} className="ad-pick-i" onClick={() => { setRates(Object.fromEntries(GAME_TYPES.map(g => [g, String(t.rates[g] ?? 0)]))); setCopy(false); }}><span>{t.name}</span><small>{ratesLine(t)}</small></button>)}</div>
    </Sheet>}
    {remove && <Sheet label={`Remove ${table.name}`} onClose={() => setRemove(false)}>
      <div><h2>Remove {table.name}?</h2><p className="cc-body">It disappears from the Live tables board. Bills already logged for {table.name} stay in History and Reports.</p></div>
      {error && <p role="alert" className="cc-error">{error}</p>}
      <button className="cc-danger" disabled={busy} onClick={() => void removeIt()}>{busy ? 'Removing…' : 'Remove table'}</button>
      <button className="cc-outline" onClick={() => setRemove(false)}>Keep table</button>
    </Sheet>}
  </div>;
}

function RatesScreen({ data, locked, save, onNavigate, onToast }: Ctx) {
  const [grid, setGrid] = useState<Record<string, Record<string, string>>>(() =>
    Object.fromEntries(data.tables.map(t => [t.id, Object.fromEntries(GAME_TYPES.map(g => [g, String(t.rates[g] ?? 0)]))])));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const first = data.tables[0];
  const submit = async () => {
    const next: ClubTable[] = [];
    for (const t of data.tables) {
      const rates: Rates = {};
      for (const g of GAME_TYPES) { const n = toRate(grid[t.id][g]); if (!rateOk(n)) { setError(`Enter a whole rate from 0 to 1,000,000 for ${t.name}, ${g}.`); return; } rates[g] = n; }
      next.push({ ...t, rates });
    }
    setBusy(true); setError('');
    try { await save(next); onToast('Rates saved'); onNavigate('/settings'); }
    catch (cause) { setError(friendly(cause)); setBusy(false); }
  };
  return <div className="pg g16 has-bar" role="region" aria-label="Rates">
    <TopBar title="Rates" onBack={() => onNavigate('/settings')}/>
    <div className="set-note">Rs per game. Every table has its own rate for each game type.</div>
    <LockNote locked={locked}/>
    {data.tables.length === 0 ? <div className="set-note">Add a table first, then set its rates.</div> : <div className="rt-grid">
      <span/>{GAME_TYPES.map(g => <span key={g} className="rt-head">{g}</span>)}
      {data.tables.map(t => <RateRow key={t.id} table={t} row={grid[t.id]} disabled={locked || busy} onChange={(g, v) => setGrid({ ...grid, [t.id]: { ...grid[t.id], [g]: v } })}/>)}
    </div>}
    {first && data.tables.length > 1 && <button className="set-link" disabled={locked || busy} onClick={() => setGrid(Object.fromEntries(data.tables.map(t => [t.id, { ...grid[first.id] }])))}><CopyIcon/>Set all tables to {first.name}’s rates</button>}
    <SaveBar label="Save rates" busy={busy} disabled={locked || data.tables.length === 0} error={error} onSave={() => void submit()}/>
  </div>;
}
function RateRow({ table, row, disabled, onChange }: { table: ClubTable; row: Record<string, string>; disabled?: boolean; onChange: (game: string, value: string) => void }) {
  return <>
    <span className="rt-name">{table.name}</span>
    {GAME_TYPES.map(g => <input key={g} className="rt-in" inputMode="numeric" autoComplete="off" aria-label={`${table.name}, ${g} rate`} value={row[g]} disabled={disabled} onChange={e => onChange(g, digits(e.target.value))}/>)}
  </>;
}

const DEFAULT_MINUTES = GAME_TYPES.map(g => minutes(GAME_DURATIONS[g]));
function Durations({ data, locked, save, onNavigate, onToast }: Ctx) {
  const original = GAME_TYPES.map(g => data.durations[g] ?? GAME_DURATIONS[g]);
  const [mins, setMins] = useState(() => original.map(minutes));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const step = (i: number, d: number) => setMins(m => m.map((v, at) => at === i ? Math.max(1, Math.min(90, v + d)) : v));
  const submit = async () => {
    // Rows left alone keep their exact seconds; only edited rows are rewritten as whole minutes.
    const durations: Record<string, number> = { ...data.durations };
    GAME_TYPES.forEach((g, i) => { durations[g] = mins[i] === minutes(original[i]) ? original[i] : mins[i] * 60; });
    setBusy(true); setError('');
    try { await save(data.tables, durations); onToast('Durations saved'); onNavigate('/settings'); }
    catch (cause) { setError(friendly(cause)); setBusy(false); }
  };
  return <div className="pg g16 has-bar" role="region" aria-label="Game durations">
    <TopBar title="Game durations" onBack={() => onNavigate('/settings')}/>
    <div className="set-note">How long each game type is allowed to run. The overtime alert on the board starts when a game passes its time.</div>
    <LockNote locked={locked}/>
    <div className="du-list">
      {GAME_TYPES.map((g, i) => <div key={g} className="du-row">
        <div className="du-t"><b>{g}</b><small>Overtime alert after {String(mins[i]).padStart(2, '0')}:00</small></div>
        <button className="du-btn" aria-label={`${g} shorter`} disabled={locked || busy} onClick={() => step(i, -1)}><Icon size={20}><path d="M5 12h14"/></Icon></button>
        <span className="du-min">{mins[i]} min</span>
        <button className="du-btn" aria-label={`${g} longer`} disabled={locked || busy} onClick={() => step(i, 1)}><Icon size={20}><path d="M12 5v14M5 12h14"/></Icon></button>
      </div>)}
    </div>
    <button className="set-link" disabled={locked || busy} onClick={() => setMins(DEFAULT_MINUTES)}>Reset to defaults ({DEFAULT_MINUTES.join(', ')})</button>
    <SaveBar label="Save durations" busy={busy} disabled={locked} error={error} onSave={() => void submit()}/>
  </div>;
}

/** Free phones: an off-by-default choice to share city, area and two counts. Changing it asks for the password again. */
function ShareUsage({ account, data, onToast }: Pick<Ctx, 'account' | 'data' | 'onToast'>) {
  const [on, setOn] = useState(sharingOn);
  const [asking, setAsking] = useState<boolean | null>(null);
  const [password, setPassword] = useState('');
  const [area, setArea] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const close = () => { setAsking(null); setPassword(''); setError(''); };
  const confirm = async () => {
    if (asking === null) return;
    if (!password) { setError('Enter your password to confirm.'); return; }
    if (asking && account.city.trim().length < 2) { setError('Add your city in Club settings first.'); return; }
    setBusy(true); setError('');
    try { await setSharing(asking, { email: account.email, clubName: account.clubName, city: account.city, data }, password, area); setOn(asking); onToast(asking ? 'Sharing is on' : 'Sharing is off and your details were deleted'); close(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not save. Try again.'); } finally { setBusy(false); }
  };
  return <>
    <button className="set-row" role="switch" aria-checked={on} onClick={() => setAsking(!on)}>
      <Icon color="#A0A0A0"><path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></Icon>
      <span className="set-row-t"><span>Share my area and basic usage</span><small>{on ? 'On. Tap to turn off' : 'Off. Helps CueCloud see where clubs are'}</small></span>
      <span className={'set-pill' + (on ? ' pro' : '')}>{on ? 'On' : 'Off'}</span>
    </button>
    {asking !== null && <Sheet label="Share my area and basic usage" onClose={close}>
      <div><h2>{asking ? 'Share with CueCloud?' : 'Stop sharing?'}</h2>
        <p className="cc-body">{asking ? 'CueCloud will see your club name, city, the area you type, how many tables you have and about how many bills you log a day. Never customer names or phone numbers. Nothing else leaves this phone, and you can turn it off at any time.' : 'Everything you shared is deleted from CueCloud. Your tables, bills and reports stay on this phone.'}</p></div>
      {asking && <Field label="Area (optional)" value={area} onChange={setArea} maxLength={60} placeholder="For example Saddar"/>}
      <Field label="Your password" type="password" value={password} onChange={setPassword} autoComplete="current-password" maxLength={72}/>
      {error && <div className="set-note" role="alert">{error}</div>}
      <button className="cc-primary" disabled={busy} onClick={() => void confirm()}>{busy ? 'Saving…' : asking ? 'Share' : 'Stop sharing and delete'}</button>
      <button className="cc-outline" onClick={close}>Cancel</button>
    </Sheet>}
  </>;
}

function Account({ account, data, onNavigate, onSignOut, onToast, proActive }: Ctx) {
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  return <div className="pg g16" role="region" aria-label="Account">
    <TopBar title="Account" onBack={() => onNavigate('/settings')}/>
    <div className="set-intro"><span className="set-avatar md" aria-hidden>{initials(account.clubName)}</span>
      <div className="set-who-t"><div className="set-name">{account.clubName}</div><div className="set-note">Owner</div></div><span className={'set-pill' + (proActive ? ' pro' : '')}>{proActive ? 'Pro' : 'Free'}</span></div>
    <Field label="Email" value={account.email} readOnly/>
    <div className="set-list">
      <button className="set-row" onClick={() => onNavigate('/settings/account/password')}><Lock size={22}/><span className="set-row-t"><span>Change password</span><small>At least {MIN_PASSWORD} characters</small></span><Chevron/></button>
      <button className="set-row" onClick={() => onNavigate('/settings/account/support')}><Icon color="#A0A0A0"><path d="M4 14v-2a8 8 0 0 1 16 0v2M4 14h3v5H4zM17 14h3v5h-3z"/></Icon><span className="set-row-t"><span>Help and support</span><small>Ask a question and read our replies</small></span><Chevron/></button>
      {!proActive && !!DEFAULT_SERVER_URL && <ShareUsage account={account} data={data} onToast={onToast}/>}
      <div className="set-row static"><Icon color="#A0A0A0"><path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/></Icon><span className="set-row-t"><span>CueCloud Pro</span><small>{proActive ? 'Active on this account' : 'Several clubs, sync, staff and the website. Start it from Settings'}</small></span></div>
    </div>
    <div className="bill-card set-offline"><Icon color={GREEN}><path d="M3 3l18 18M2 9a15 15 0 0 1 5-3M22 9a15 15 0 0 0-8-4M5 12.5a10 10 0 0 1 3-2M19 12.5a10 10 0 0 0-3-2M8.5 16a5 5 0 0 1 7 0"/></Icon>
      <div className="set-note">Your tables, bills and reports are saved on this phone and work without internet. {proActive ? 'Nothing is sent to a server unless you turn on sharing above.'
        : DEFAULT_SERVER_URL ? 'The only thing we receive from this phone is what the sharing switch above covers.' : 'Nothing is sent to a server.'}</div></div>
    <button className="cc-outline set-signout" onClick={() => setConfirm(true)}><Icon size={20}><path d="M9 4H5v16h4M16 8l4 4-4 4M20 12H9"/></Icon>Sign out</button>
    {confirm && <Sheet label="Sign out" onClose={() => setConfirm(false)}>
      <div><h2>Sign out of this phone?</h2><p className="cc-body">Your club data stays saved on this phone and comes back when you sign in again with the same account.</p></div>
      <button className="cc-danger" disabled={busy} onClick={async () => { setBusy(true); try { await onSignOut(); } finally { setBusy(false); } }}>{busy ? 'Signing out…' : 'Sign out'}</button>
      <button className="cc-outline" onClick={() => setConfirm(false)}>Stay signed in</button>
    </Sheet>}
  </div>;
}

function ChangePassword({ account, onNavigate, onToast }: Ctx) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const submit = async () => {
    if (!current) { setError('Enter your current password.'); return; }
    if (next.length < MIN_PASSWORD) { setError(`New password must be at least ${MIN_PASSWORD} characters.`); return; }
    if (next !== again) { setError('The new passwords don’t match.'); return; }
    setBusy(true); setError('');
    try { await changeAccountPassword(account.email, current, next); onToast('Password updated'); onNavigate('/settings/account'); }
    catch (cause) { if (mounted.current) { setError(cause instanceof Error ? cause.message : 'Could not change the password. Try again.'); setBusy(false); } }
  };
  return <div className="pg g16 has-bar" role="region" aria-label="Change password">
    <TopBar title="Change password" onBack={() => onNavigate('/settings/account')}/>
    <Field label="Current password" type="password" value={current} onChange={setCurrent} autoComplete="current-password" maxLength={72}/>
    <Field label="New password" type="password" value={next} onChange={setNext} autoComplete="new-password" maxLength={72} placeholder={`At least ${MIN_PASSWORD} characters`}/>
    <Field label="Confirm new password" type="password" value={again} onChange={setAgain} autoComplete="new-password" maxLength={72}/>
    <div className="pg-meta">You stay signed in on this phone after changing it.</div>
    <SaveBar label="Update password" busy={busy} error={error} onSave={() => void submit()}/>
  </div>;
}
