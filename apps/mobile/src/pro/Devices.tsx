import { useState } from 'react';
import { Share } from '@capacitor/share';
import { agoLabel, clockTime, waitingChanges } from '../../../../src/core/sync-view';
import type { Entitlement } from '../../../../src/core/entitlements';
import type { ProDeviceDto } from '../../../../src/core/pro-devices';
import { DEFAULT_SERVER_URL, signUpConfigured } from '../club-signup';
import type { DurableClubRepository, LocalAccount } from '../durable-club';
import { Chevron, Field, TopBar } from '../Settings';
import { setActiveClub, writeProCache } from '../pro-gate';
import { addClub, dbNameFor, ensureFirstClub, readClubs, type RegistryClub } from './club-registry';
import { createClubDb } from './club-db';
import type { ProClubDto } from '../../../../src/core/pro-clubs';
import { fetchCloudClubs, fetchDevices, registerClub, renameDevice, restorePro, revokeDevice, type ProAuth } from './pro-api';
import { longDate, messageOf, PasswordSheet, planLabel } from './ProUi';
import Conflicts from './Conflicts';

const SYNC = '/settings/pro/sync';
const INSTALL_URL = (import.meta.env.VITE_ANDROID_INSTALL_URL as string | undefined)?.trim();

type Props = {
  repository: DurableClubRepository; account: LocalAccount; entitlement?: Entitlement; club?: RegistryClub;
  area?: string; item?: string; now: number; onNavigate: (path: string) => void;
  onEntitlement: (value: Entitlement) => void; onToast: (message: string) => void;
};

export default function Devices({ repository, account, entitlement, club, area, item, now, onNavigate, onEntitlement, onToast }: Props) {
  const status = repository.status();
  const [devices, setDevices] = useState<ProDeviceDto[] | null>(null);
  const [ask, setAsk] = useState<'link' | 'list' | 'rename' | 'revoke' | 'clubs' | null>(null);
  const [cloudClubs, setCloudClubs] = useState<ProClubDto[]>([]);
  const [clubsLoaded, setClubsLoaded] = useState(false);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const canConnect = !!DEFAULT_SERVER_URL && signUpConfigured();
  const thisDevice = devices?.find(device => device.id === status.deviceId);
  const device = devices?.find(row => row.id === item);
  const go = (path: string) => { setError(''); onNavigate(path); };
  const run = async (action: () => Promise<void>) => {
    setBusy(true); setError('');
    try { await action(); } catch (cause) { setError(messageOf(cause)); }
    finally { setBusy(false); }
  };
  const sync = () => void run(() => repository.sync());
  const link = async (auth: ProAuth) => {
    const current = await restorePro(auth);
    writeProCache(account.userId, current);
    if (!current.pro) {
      setAsk(null);
      onEntitlement(current);
      go('/settings/pro/billing');
      return;
    }
    // Keep the local outbox when this is the first device. Joining a club with
    // cloud history follows the repository's existing archive-and-adopt flow.
    if (club) await registerClub(auth, club);
    const upload = !!status.pending;
    const linking = repository.upgradeToCloud(DEFAULT_SERVER_URL, auth.token, { deviceName: name.trim(), proClubId: club?.id });
    setAsk(null);
    setBusy(true);
    onEntitlement(current);
    go(SYNC + '/upload');
    try { await linking; }
    catch (cause) { setError(messageOf(cause)); }
    finally { setBusy(false); }
    if (!upload && repository.status().paired && !repository.status().error && location.hash === '#' + SYNC + '/upload') go(SYNC);
  };

  const openCloudClub = (selected: ProClubDto) => void run(async () => {
    if (!entitlement?.pro) throw new Error('Check your plan again before opening another club.');
    const existing = readClubs(account.userId).find(row => row.id === selected.id);
    if (existing?.archivedAt) throw new Error('Restore this club in My clubs before opening it.');
    if (existing && existing.id === club?.id) return;
    if (!existing) {
      ensureFirstClub(account.userId, { name: account.clubName, city: account.city, address: account.address ?? '' }, now);
      const local = readClubs(account.userId).filter(row => !row.archivedAt);
      if (local.length >= entitlement.limits.clubs) throw new Error('Archive a club before adding this one to the phone.');
      await createClubDb(dbNameFor(selected.id), { account: { ...account, clubName: selected.name, city: selected.city, address: selected.address } });
      addClub(account.userId, selected, entitlement.limits.clubs, now);
    }
    setActiveClub(account.userId, existing?.dbName ?? dbNameFor(selected.id));
    location.hash = SYNC;
    location.reload();
  });

  if (area === 'conflicts') return <Conflicts repository={repository} selected={item} onNavigate={go} onToast={onToast}/>;

  const sheet = ask && <PasswordSheet email={account.email} ownerId={account.userId} title="Confirm it’s you"
    body="Enter the password for your CueCloud account." cta={{ link: 'Connect this phone', list: 'Load devices', rename: 'Save name', revoke: 'Sign out device', clubs: 'Load clubs' }[ask]}
    danger={ask === 'revoke'} onClose={() => setAsk(null)} onDone={async auth => {
      if (ask === 'link') { await link(auth); return; }
      if (ask === 'list') setDevices((await fetchDevices(auth)).devices.filter(row => row.clubId === status.clubId));
      if (ask === 'clubs') {
        const current = await restorePro(auth);
        if (!current.pro) throw new Error('An active Pro plan is required to load cloud clubs.');
        setCloudClubs(await fetchCloudClubs(auth));
        setClubsLoaded(true);
        writeProCache(account.userId, current);
        onEntitlement(current);
      }
      if (ask === 'rename' && device) {
        const updated = await renameDevice(auth, device.id, name);
        if (device.id === status.deviceId) await repository.nameThisDevice(updated.name);
        setDevices(rows => rows?.map(row => row.id === updated.id ? updated : row) ?? null);
        onToast('Device name saved');
      }
      if (ask === 'revoke' && device) {
        await revokeDevice(auth, device.id);
        if (device.id === status.deviceId) await repository.unlink();
        setDevices(rows => rows?.filter(row => row.id !== device.id) ?? null);
        go(SYNC);
        onToast('Device signed out');
      }
      setAsk(null);
    }}/>;

  if (area === 'add') return <div className="pg g16 has-bar">
    <TopBar title="Add another phone" onBack={() => go(SYNC)}/>
    <p className="pg-meta">Use the same club on a phone or tablet. Sign in with the owner account.</p>
    <ol className="set-list pro-sync-steps">
      <li className="set-row static"><span className="cs-ava">1</span><span className="set-row-t"><span>Install CueCloud</span><small>Open the app on the other device</small></span></li>
      <li className="set-row static"><span className="cs-ava">2</span><span className="set-row-t"><span>Sign in as the owner</span><small>Use the same email and password</small></span></li>
      <li className="set-row static"><span className="cs-ava">3</span><span className="set-row-t"><span>Connect under Settings</span><small>{club ? 'Find this club under Devices and sync, then connect the phone' : 'Open Devices and sync and name the device'}</small></span></li>
    </ol>
    <div className="bill-card pro-sync-card">
      <div><b>Sign in with</b><p className="pg-meta break-all">{account.email}</p></div>
      <button className="cc-outline" disabled={busy} onClick={() => void run(async () => { await navigator.clipboard.writeText(account.email); onToast('Email copied'); })}>Copy email</button>
    </div>
    {error && <p role="alert" className="cc-error">{error}</p>}
    {INSTALL_URL?.startsWith('https://') && <button className="cc-primary" onClick={() => void run(async () => { await Share.share({ title: 'Install CueCloud', url: INSTALL_URL }); })}>Share install link</button>}
  </div>;

  if (area === 'device' && device) return <div className="pg g16 has-bar">
    <TopBar title="Device" onBack={() => go(SYNC)}/>
    <div className="bill-card pro-sync-card">
      <h1>{device.name || 'Unnamed device'}</h1>
      <p className="pg-meta">{[device.model, device.online ? 'Online' : 'Offline'].filter(Boolean).join(' · ')}</p>
      <dl className="pro-device-info">
        <dt>Last seen</dt><dd>{agoLabel(device.lastSeenAt, now)}</dd>
        <dt>Signed in as</dt><dd>{device.signedInAs || 'Signed out'}</dd>
        <dt>App version</dt><dd>{device.appVersion || '—'}</dd>
        <dt>Added</dt><dd>{longDate(device.addedAt)}</dd>
      </dl>
    </div>
    <Field label="Device name" value={name} onChange={setName} maxLength={40}/>
    <p className="pg-meta">Signing out ends this device’s access to {account.clubName}. Its saved data stays on the device.</p>
    <div className="set-savebar">
      <button className="cc-danger" onClick={() => setAsk('revoke')}>Sign out this device</button>
      <button className="cc-primary" disabled={!name.trim() || name.trim() === device.name} onClick={() => setAsk('rename')}>Save name</button>
    </div>
    {sheet}
  </div>;

  if (area === 'upload') {
    const total = Math.max(status.uploadTotal, status.pending);
    const complete = status.paired && !status.pending && !status.error;
    return <div className="pg g16 has-bar">
      <TopBar title="Cloud setup" onBack={() => go(SYNC)}/>
      <h1>{complete ? account.clubName + ' is synced' : 'Moving ' + account.clubName + ' to the cloud'}</h1>
      <div className="bill-card pro-sync-card">
        {entitlement && <p>Subscription confirmed · {planLabel(entitlement)}</p>}
        <p className="pg-meta break-all">{account.email}</p>
        {total > 0 && <progress aria-label="Club upload progress" max={total} value={total - status.pending}/>}
        <p role="status">{complete ? 'Upload complete' : status.paired ? status.pending + ' changes waiting to upload' : busy ? 'Connecting this phone…' : 'This phone is on local storage'}</p>
        {!!status.deviceName && <p className="pg-meta">{status.deviceName}</p>}
        {(error || status.error) && <p className="cc-error" role="alert">{error || status.error}</p>}
      </div>
      {status.paired && status.pending > 0 && !busy && !status.conflict && <button className="cc-outline" onClick={sync}>Try to sync now</button>}
      <button className="cc-primary" onClick={() => go(complete ? '/settings/pro/welcome' : status.conflict || !status.paired ? SYNC : '/tables')}>{complete ? 'Continue' : status.conflict || !status.paired ? 'Back to Devices and sync' : 'Go to Live tables'}</button>
    </div>;
  }

  const waiting = status.paired && status.pending > 0 ? waitingChanges(repository.pendingEvents(), repository.read()) : [];
  const offline = status.paired && !!status.offlineSince;
  return <div className="pg g16 has-bar">
    <TopBar title="Devices and sync" onBack={() => go('/settings')}/>
    <div className={'bill-card pro-sync-card' + (offline || status.conflict ? ' pro-sync-attention' : '')}>
      <h1>{!status.paired ? 'On this phone' : status.conflict ? 'Changes need review' : offline ? 'You’re offline' : status.error ? 'Sync needs attention' : status.pending ? 'Changes waiting to upload' : status.connected ? 'All changes are synced' : 'Connecting…'}</h1>
      <p className="pg-meta">{!status.paired ? 'Connect this phone to share your club across devices.' : offline ? 'Keep working. Saved changes upload when the connection returns.' : 'Last sync ' + agoLabel(status.lastSync, now)}</p>
      {status.paired && !status.conflict && <button className="cc-outline" disabled={busy} onClick={sync}>{busy ? 'Syncing…' : offline ? 'Try to sync now' : 'Sync now'}</button>}
      {status.conflict && <button className="cc-outline" onClick={() => go(SYNC + '/conflicts')}>Review changes</button>}
      {status.uploadTotal > 0 && <button className="set-link" onClick={() => go(SYNC + '/upload')}>View upload progress</button>}
      {status.paired && status.error && !offline && !status.conflict && <p role="status" className="pg-meta">{status.error}</p>}
    </div>
    {!status.paired && <div className="set-list pro-sync-card">
      <Field label="Name this phone" value={name} onChange={setName} maxLength={40} placeholder="Counter phone"/>
      {!!status.pending && <p className="pg-meta">If this club already has cloud history, the saved changes on this phone go into a local archive.</p>}
      {!canConnect && <p className="pg-meta">Cloud sign-in is unavailable in this build.</p>}
      <button className="cc-primary" disabled={!canConnect || busy || !name.trim()} onClick={() => setAsk('link')}>Connect this phone</button>
    </div>}
    {!!waiting.length && <section className="set-list pro-sync-card" aria-label="Waiting changes">
      <h2>{waiting.length} change{waiting.length === 1 ? '' : 's'} waiting</h2>
      {status.offlineSince && <p className="pg-meta">Offline since {clockTime(status.offlineSince)}</p>}
      <ul className="pro-sync-queue">{waiting.slice(0, 4).map(change => <li key={change.id}><span>{change.label}</span><time dateTime={change.at}>{clockTime(change.at)}</time></li>)}</ul>
      {waiting.length > 4 && <p className="pg-meta">And {waiting.length - 4} more</p>}
    </section>}
    {status.paired && <>
      <h2 className="set-section">Devices on {account.clubName}</h2>
      <div className="set-list">
        <div className="set-row static"><span className="cs-ava" aria-hidden>●</span><span className="set-row-t"><span>{thisDevice?.name || status.deviceName || 'This phone'}</span><small>{status.connected ? 'Online' : 'Offline'}</small></span><span className="set-pill">You</span></div>
        {devices?.map(row => <button className="set-row" key={row.id} onClick={() => { setName(row.name); go(SYNC + '/device/' + encodeURIComponent(row.id)); }}>
          <span className="set-row-t"><span>{row.id === status.deviceId ? 'Manage this phone' : row.name || 'Unnamed device'}</span><small>{[row.model, 'Last seen ' + agoLabel(row.lastSeenAt, now)].filter(Boolean).join(' · ')}</small></span><Chevron/>
        </button>)}
        {canConnect && <button className="set-row" onClick={() => setAsk('list')}><span className="set-row-t">{devices ? 'Refresh device list' : 'Load devices'}</span><Chevron/></button>}
      </div>
      <button className="cc-outline" onClick={() => go(SYNC + '/add')}>Add another phone</button>
    </>}
    {canConnect && <button className="cc-outline" disabled={busy} onClick={() => setAsk('clubs')}>Find other cloud clubs</button>}
    {clubsLoaded && <div className="set-list">
      {cloudClubs.filter(row => row.id !== club?.id).map(row => <button className="set-row" key={row.id} disabled={busy} onClick={() => openCloudClub(row)}><span className="set-row-t"><span>{row.name}</span>{row.city && <small>{row.city}</small>}</span><Chevron/></button>)}
      {!cloudClubs.some(row => row.id !== club?.id) && <p className="pro-sync-card pg-meta">No other cloud clubs are connected.</p>}
    </div>}
    {!!status.conflicts && status.currentStaff?.role === 'owner' && <button className="cc-outline" onClick={() => go(SYNC + '/conflicts')}>Saved club archives</button>}
    {error && <p role="alert" className="cc-error">{error}</p>}
    {sheet}
  </div>;
}
