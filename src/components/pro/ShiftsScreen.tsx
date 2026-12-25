'use client';

import { useCallback, useEffect, useState } from 'react';
import type { ShiftDto, ShiftTotals } from '@/core/staff-shifts';
import { proApi } from '@/lib/pro-client';
import { CARD, clock, LoadError, Locked, lockedReason, longDate, messageOf, OUTLINE, PageHeader, rs } from './ProUi';

type Report = ShiftDto & { totals: ShiftTotals };

/** The phone's Shift report for the owner: each person's shift with its sales and cash. Shifts are opened and closed on the phones. */
export default function ShiftsScreen() {
  const [shifts, setShifts] = useState<Report[] | null>(null);
  const [selected, setSelected] = useState('');
  const [loadError, setLoadError] = useState('');
  const [locked, setLocked] = useState<'pro' | 'connect' | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setBusy(true); setLoadError('');
    try { setShifts((await proApi<{ shifts: Report[] }>('/api/owner/shifts')).shifts); setLocked(null); }
    catch (cause) { const reason = lockedReason(cause); if (reason) setLocked(reason); else setLoadError(messageOf(cause)); }
    setBusy(false);
  }, []);
  useEffect(() => { void load(); }, [load]);

  if (locked) return <div className="flex flex-col gap-3 max-w-[640px]"><PageHeader title="Shift report"/><Locked reason={locked} feature="The shift report"/></div>;
  if (loadError) return <LoadError message={loadError} onRetry={() => void load()}/>;
  if (!shifts) return <div className="text-[13px] text-textSecondary p-4" role="status">Loading shifts…</div>;

  const report = shifts.find(row => row.id === selected) ?? shifts[0];
  const rows: [string, number | null][] = report ? [
    ['Sales', report.totals.sales],
    ['Cash in', report.totals.collected],
    ['Unpaid on bills logged', report.totals.due],
    ['Refunds', report.totals.refunded],
    ['Discounts', report.totals.discounts],
    ['Net cash', report.totals.cash],
    ['Cash handed over', report.cashHandedOver],
  ] : [];

  return (
    <div className="flex flex-col gap-3 max-w-[640px]">
      <PageHeader title="Shift report" note="Totals include every change the phones have uploaded."/>
      {shifts.length === 0 ? (
        <div className={`${CARD} text-[13px] text-textSecondary`}>No shifts yet. A shift starts when a staff member signs in with their PIN on a club phone.</div>
      ) : <>
        <label className="block">
          <span className="block text-[12px] text-textSecondary mb-1.5">Shift</span>
          <select value={report?.id ?? ''} onChange={event => setSelected(event.target.value)} className="w-full h-11 px-3 rounded-md border border-border bg-secondary text-[14px] outline-none focus:border-green">
            {shifts.map(row => <option key={row.id} value={row.id}>{row.staffName} · {longDate(row.startedAt)} · {clock(row.startedAt)}{row.endedAt ? '' : ' · On shift'}</option>)}
          </select>
        </label>
        {report && (
          <div className={CARD}>
            <div className="flex items-start justify-between gap-3 mb-3">
              <div>
                <div className="text-[18px] font-bold">{report.staffName}</div>
                <div className="text-[12px] text-textSecondary">{longDate(report.startedAt)}, {clock(report.startedAt)} to {report.endedAt ? clock(report.endedAt) : 'now'}</div>
              </div>
              <span className={`text-[12px] font-semibold whitespace-nowrap ${report.endedAt ? 'text-textSecondary' : 'text-green'}`}>● {report.endedAt ? 'Closed' : 'On shift'}</span>
            </div>
            <dl className="divide-y divide-border">
              {rows.filter(([, value]) => value !== null).map(([label, value]) => (
                <div key={label} className="flex justify-between py-2 text-[14px]"><dt className="text-textSecondary">{label}</dt><dd className="font-medium tabular-nums">{rs(value as number)}</dd></div>
              ))}
            </dl>
          </div>
        )}
        {report && report.totals.byTable.length > 0 && (
          <div className={CARD}>
            <div className="text-[14px] font-semibold mb-2">By table</div>
            <ul className="divide-y divide-border">
              {report.totals.byTable.map((row, index) => <li key={index} className="flex justify-between py-2 text-[14px]"><span>{row.name} · {row.games} {row.games === 1 ? 'game' : 'games'}</span><span className="tabular-nums">{rs(row.sales)}</span></li>)}
            </ul>
          </div>
        )}
      </>}
      <button disabled={busy} onClick={() => void load()} className={OUTLINE}>{busy ? 'Refreshing…' : 'Refresh totals'}</button>
    </div>
  );
}
