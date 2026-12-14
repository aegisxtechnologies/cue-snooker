import { useEffect, useState } from 'react';
import { reportCsv } from '../../../../src/core/accounting';
import type { CloudBackup } from '../../../../src/core/pro-cloud';
import type { DurableClubRepository } from '../durable-club';
import { saveCsv } from '../secure-secrets';
import { Chevron, TopBar } from '../Settings';
import { Sheet } from '../TableSheets';
import { longDate, messageOf } from './ProUi';
import { clockTime } from '../../../../src/core/sync-view';

const ROOT = '/settings/pro/backups';
const labels = { manual: 'Manual backup', auto: 'Nightly backup', pre_restore: 'Before restore' } as const;
const describe = (backup: CloudBackup) => `${backup.billCount.toLocaleString()} bills · ${backup.dayCount} days · ${(backup.sizeBytes / 1024).toLocaleString(undefined, { maximumFractionDigits: 1 })} KB`;
const date = (backup: CloudBackup) => `${longDate(backup.createdAt)}, ${clockTime(backup.createdAt)}`;

export default function Backup({ repository, restore, onNavigate, onToast }: {
  repository: DurableClubRepository; restore: boolean; onNavigate: (path: string) => void; onToast: (message: string) => void;
}) {
  const [cloud, setCloud] = useState<{ revision: number; backups: CloudBackup[] } | null>(null);
  const [selected, setSelected] = useState<CloudBackup | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const status = repository.status();
  const connectedOwner = status.paired && status.currentStaff?.role === 'owner';
  const newest = cloud?.backups[0];
  const run = async (action: () => Promise<void>) => {
    setBusy(true); setError('');
    try { await action(); } catch (cause) { setError(messageOf(cause)); }
    finally { setBusy(false); }
  };
  const load = async () => { setCloud(await repository.listCloudBackups()); };
  useEffect(() => { if (connectedOwner) void run(load); }, [repository, connectedOwner]);

  return <div className="pg g16 has-bar">
    <TopBar title={restore ? 'Restore' : 'Cloud backup'} onBack={() => onNavigate(restore ? ROOT : '/settings')}/>
    {!connectedOwner && <div className="bill-card pro-sync-card">
      <p>Connect this club and sign in as the owner to use cloud backups.</p>
      <button className="cc-primary" onClick={() => onNavigate('/settings/pro/sync')}>Devices and sync</button>
    </div>}
    {connectedOwner && (restore ? <>
      <p className="pg-meta">Restoring replaces this club’s cloud records. CueCloud saves the current cloud copy first and archives the records on this phone.</p>
      {(cloud?.backups.length ?? 0) > 0 ? <div className="set-list">{cloud!.backups.map(row => <button className="set-row" key={row.id} disabled={busy} onClick={() => { setError(''); setSelected(row); }}>
        <span className="set-row-t"><span>{date(row)}</span><small>{labels[row.kind]} · {describe(row)}</small></span><Chevron/>
      </button>)}</div> : <p className="pg-meta">{busy ? 'Loading backups…' : 'No backups are available yet.'}</p>}
      <button className="cc-outline" disabled={busy} onClick={() => void run(async () => { await repository.sync(); await load(); })}>Refresh backups</button>
    </> : <>
      <div className="bill-card pro-sync-card">
        <h1>{newest ? 'Backed up ' + date(newest) : busy ? 'Checking backups…' : 'No cloud backup yet'}</h1>
        {newest && <p className="pg-meta">{describe(newest)}</p>}
        <button className="cc-primary" disabled={busy} onClick={() => void run(async () => {
          await repository.sync(); await repository.createCloudBackup(); await load(); onToast('Cloud backup saved');
        })}>Back up now</button>
      </div>
      <div className="set-list">
        <div className="set-row static"><span className="set-row-t"><span>Automatic backup</span><small>After 4:00 AM Karachi time when scheduled on the server</small></span></div>
        <button className="set-row" onClick={() => onNavigate(ROOT + '/restore')}><span className="set-row-t"><span>Restore from a backup</span><small>{cloud?.backups.length ?? 0} available</small></span><Chevron/></button>
      </div>
      <p className="pg-meta">Backups contain uploaded tables, rates, bills and staff names. A restore keeps current staff sign-ins and access settings.</p>
    </>)}
    {!restore && <button className="cc-outline" disabled={busy} onClick={() => void run(async () => {
      const saved = await saveCsv('cue-club-history.csv', reportCsv(repository.read(), -Infinity, Infinity));
      if (saved) onToast('CSV exported');
    })}>Export a CSV copy</button>}
    {error && !selected && <p role="alert" className="cc-error">{error}</p>}
    {selected && cloud && <Sheet label="Restore backup" onClose={() => { if (!busy) setSelected(null); }}>
      <h2>Restore backup from {date(selected)}?</h2>
      <p className="cc-help">Connected phones will pick up the restored records when they sync. Any waiting changes on this phone must upload first.</p>
      {error && <p role="alert" className="cc-error">{error}</p>}
      <button className="cc-danger" disabled={busy || !!status.pending} onClick={() => void run(async () => {
        await repository.restoreCloudBackup(selected.id, cloud.revision);
        setSelected(null); onToast('Backup restored'); onNavigate(ROOT);
        await load();
      })}>{busy ? 'Restoring…' : 'Restore this backup'}</button>
      {!!status.pending && <p className="pg-meta">Close this sheet and refresh backups to upload waiting changes.</p>}
      <button className="cc-outline" disabled={busy} onClick={() => { setSelected(null); setError(''); }}>Keep current records</button>
    </Sheet>}
  </div>;
}
