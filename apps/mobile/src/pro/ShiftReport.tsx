import { useEffect, useState } from 'react';
import type { ShiftDto, ShiftTotals } from '../../../../src/core/staff-shifts';
import { clockTime } from '../../../../src/core/sync-view';
import type { DurableClubRepository } from '../durable-club';
import { Field, TopBar } from '../Settings';
import { Sheet } from '../TableSheets';
import { longDate, messageOf, rs } from './ProUi';

type Report = ShiftDto & { totals: ShiftTotals };

export default function ShiftReport({ repository, onBack, onToast }: {
  repository: DurableClubRepository; onBack: () => void; onToast: (message: string) => void;
}) {
  const [shifts, setShifts] = useState<Report[]>([]);
  const [selected, setSelected] = useState('');
  const [closing, setClosing] = useState(false);
  const [cash, setCash] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const status = repository.status();
  const viewer = status.currentStaff;
  const report = shifts.find(row => row.id === selected) ?? shifts[0];
  const current = shifts.find(row => row.staffId === viewer?.id && row.deviceId === status.deviceId && !row.endedAt);
  const load = async () => {
    const result = await repository.accountAction({ action: 'shift-list' });
    setShifts(result.shifts);
  };
  const run = async (action: () => Promise<void>) => {
    setBusy(true); setError('');
    try { await action(); } catch (cause) { setError(messageOf(cause)); }
    finally { setBusy(false); }
  };
  useEffect(() => { if (viewer) void run(load); }, [repository, viewer?.id]);
  return <div className="pg g16 has-bar">
    <TopBar title="Shift report" onBack={onBack}/>
    {error && !closing && <p role="alert" className="cc-error">{error}</p>}
    <p className="pg-meta">Totals include changes uploaded to CueCloud.</p>
    {shifts.length > 0 && <label className="cc-field">Shift<select className="pro-shift-select" value={report?.id ?? ''} onChange={event => setSelected(event.target.value)}>
      {shifts.map(row => <option key={row.id} value={row.id}>{row.staffName} · {longDate(row.startedAt)} · {clockTime(row.startedAt)}{row.endedAt ? '' : ' · Open'}</option>)}
    </select></label>}
    {report && <div className="bill-card pro-sync-card">
      <h1>{report.staffName}</h1>
      <p className="pg-meta">{clockTime(report.startedAt)} to {report.endedAt ? clockTime(report.endedAt) : 'now'} · {report.endedAt ? 'Closed' : 'On shift'}</p>
      <dl className="pro-device-info">
        <dt>Sales</dt><dd>{rs(report.totals.sales)}</dd>
        <dt>Cash in</dt><dd>{rs(report.totals.collected)}</dd>
        <dt>Unpaid on bills logged</dt><dd>{rs(report.totals.due)}</dd>
        <dt>Refunds</dt><dd>{rs(report.totals.refunded)}</dd>
        <dt>Discounts</dt><dd>{rs(report.totals.discounts)}</dd>
        <dt>Net cash</dt><dd>{rs(report.totals.cash)}</dd>
        {report.cashHandedOver !== null && <><dt>Cash handed over</dt><dd>{rs(report.cashHandedOver)}</dd></>}
      </dl>
    </div>}
    {report && report.totals.byTable.length > 0 && <div className="bill-card pro-sync-card"><h2>By table</h2>
      <ul className="pro-sync-queue">{report.totals.byTable.map((row, index) => <li key={index}><span>{row.name} · {row.games} games</span><span>{rs(row.sales)}</span></li>)}</ul>
    </div>}
    {current && report?.id === current.id && <button className="cc-primary" disabled={busy} onClick={() => {
      setError(''); setCash(String(Math.max(0, current.totals.cash))); setClosing(true);
    }}>Close shift and hand over</button>}
    {!current && <button className="cc-primary" disabled={busy || !viewer} onClick={() => void run(async () => {
      const result = await repository.accountAction({ action: 'shift-open' });
      setSelected(result.shift.id);
      await load();
    })}>Start my shift</button>}
    <button className="cc-outline" disabled={busy} onClick={() => void run(async () => { await repository.sync(); await load(); })}>{busy ? 'Please wait…' : 'Refresh totals'}</button>
    {closing && current && <Sheet label="Close shift" onClose={() => { if (!busy) setClosing(false); }}>
      <h2>Close shift and hand over</h2>
      <Field label="Cash handed over (Rs)" value={cash} onChange={value => setCash(value.replace(/\D/g, '').slice(0, 10))} inputMode="numeric"/>
      {error && <p role="alert" className="cc-error">{error}</p>}
      <button className="cc-primary" disabled={busy || !cash} onClick={() => void run(async () => {
        await repository.accountAction({ action: 'shift-close', shiftId: current.id, cashHandedOver: Number(cash) });
        setClosing(false); onToast('Shift closed');
        await load();
      })}>Confirm handover</button>
      <button className="cc-outline" disabled={busy} onClick={() => setClosing(false)}>Keep shift open</button>
    </Sheet>}
  </div>;
}
