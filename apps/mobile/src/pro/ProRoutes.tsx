// Every Pro screen lives behind this one lazily loaded module. The Free app never imports it at
// start-up (see main.tsx), so a Free phone does no Pro work and makes no network call.
import { lazy, Suspense, useState } from 'react';
import type { Entitlement } from '../../../../src/core/entitlements';
import { cacheIsPro } from '../../../../src/core/entitlements';
import type { ClubSnapshot } from '../club-repository';
import { PAYMENT_MANUAL, readProCache } from '../pro-gate';
import type { DurableClubRepository, LocalAccount } from '../durable-club';
import { DEFAULT_CLUB_DB } from '../pro-gate';
import Billing from './Billing';
import Devices from './Devices';
import ClubRoutes from './ClubRoutes';
import { readClubs, visibleClubs } from './club-registry';
import ProSettings from './ProSettings';
import ProUpgrade from './ProUpgrade';
import ProWelcome from './ProWelcome';
import ShiftReport from './ShiftReport';
import Team from './Team';
import Backup from './Backup';
import AutoSummary from './AutoSummary';
import Activity from './Activity';

// How to pay (P37) exists only in builds made with VITE_PAYMENT_UI="manual". Otherwise this is null at compile time and
// the screen, its payment accounts and its wording are not part of the app at all.
const HowToPay = PAYMENT_MANUAL ? lazy(() => import('./HowToPay')) : null;

interface Props {
  account?: LocalAccount;
  repository?: DurableClubRepository;
  /** The path after /settings, for example ['pro', 'billing']. Empty is the Pro settings hub. */
  sub: string[];
  /** What to draw: the Settings area (default), the "Switch club" sheet over the board, or the all-clubs overview. */
  mode?: 'settings' | 'switcher' | 'overview' | 'shift';
  /** The club that is open: its saved data and the database it lives in. */
  data: ClubSnapshot; openDb: string; now: number;
  onNavigate: (path: string) => void;
  onToast: (message: string) => void;
  /** Called after the cached entitlement changed, so the shell re-reads it. */
  onEntitlement: () => void;
  onClose?: () => void;
}

export default function ProRoutes(props: Props) {
  if (props.mode === 'shift' && props.repository) {
    const owner = props.repository.status().currentStaff?.role === 'owner';
    return <ShiftReport repository={props.repository} onBack={() => props.onNavigate(owner ? '/settings/pro/staff' : '/tables')} onToast={props.onToast}/>;
  }
  return props.account ? <OwnerRoutes {...props} account={props.account}/> : null;
}

function OwnerRoutes({ repository, account, sub, mode = 'settings', data, openDb, now, onNavigate, onToast, onEntitlement, onClose }: Props & { account: LocalAccount }) {
  const [, bump] = useState(0);
  const cache = readProCache(account.userId);
  const entitlement = cache?.entitlement;
  const active = cacheIsPro(cache, Date.now());
  const changed = (_: Entitlement) => { bump(n => n + 1); onEntitlement(); };
  const [, area, detail, item] = sub;
  const current = openDb === DEFAULT_CLUB_DB ? undefined : readClubs(account.userId).find(club => club.dbName === openDb && !club.archivedAt);
  const cloud = !!repository && (openDb === DEFAULT_CLUB_DB || !!current);
  if (mode === 'shift') return null;
  if (active && entitlement && (mode !== 'settings' || sub[0] === 'clubs')) {
    return <ClubRoutes area={{ account, data, openDb, now, limit: entitlement.limits.clubs }} mode={mode === 'settings' ? 'settings' : mode} area2={area} onNavigate={onNavigate} onToast={onToast} onClose={onClose}/>;
  }
  if (mode !== 'settings') return null;
  if (active && sub[0] === 'pro' && area === 'staff' && repository) {
    return <Team repository={repository} clubName={account.clubName} area={detail} onNavigate={onNavigate} onToast={onToast}/>;
  }
  if (active && sub[0] === 'pro' && repository) {
    if (area === 'backups') return <Backup repository={repository} restore={detail === 'restore'} onNavigate={onNavigate} onToast={onToast}/>;
    if (area === 'activity') return <Activity repository={repository} onNavigate={onNavigate}/>;
    if (area === 'summary') return <AutoSummary repository={repository} preview={detail === 'preview'} onNavigate={onNavigate} onToast={onToast}/>;
  }
  if (sub[0] === 'pro' && area === 'sync' && cloud) {
    return <Devices repository={repository!} account={account} club={current} entitlement={entitlement} area={detail} item={item} now={now} onNavigate={onNavigate} onEntitlement={changed} onToast={onToast}/>;
  }
  if (sub[0] !== 'pro') {
    if (!active || !entitlement) return null;
    return <ProSettings cloud={cloud} clubName={account.clubName} email={account.email} entitlement={entitlement} clubCount={Math.max(1, visibleClubs(readClubs(account.userId)).length)} onNavigate={onNavigate}/>;
  }
  // A manually billed account whose grace ran out is paused, but it pays by sending money, not by buying a plan: it
  // gets the billing screen (with the payments list and, where this build shows it, How to pay) instead of the upgrade screen.
  const lapsedManual = !!entitlement && !active && entitlement.provider === 'manual';
  if (!entitlement || (!active && !lapsedManual)) {
    return <ProUpgrade account={account} paused={entitlement?.state === 'paused'} keptClubId={entitlement?.activeClubId} onNavigate={onNavigate} onEntitlement={changed}/>;
  }
  if (area === 'welcome' && active) return <ProWelcome clubName={account.clubName} onDone={() => onNavigate('/settings')} onStaff={repository ? () => onNavigate('/settings/pro/staff') : undefined} onSummary={repository ? () => onNavigate('/settings/pro/summary') : undefined} onDevices={cloud ? () => onNavigate('/settings/pro/sync') : undefined} onClub={() => onNavigate('/settings/clubs/add')}/>;
  if (area === 'how-to-pay' && HowToPay) {
    return <Suspense fallback={null}><HowToPay account={account} entitlement={entitlement} onBack={() => onNavigate('/settings/pro/billing')} onEntitlement={changed} onToast={onToast}/></Suspense>;
  }
  return <Billing account={account} entitlement={entitlement} cancelOpen={area === 'cancel'} onNavigate={onNavigate} onEntitlement={changed} onToast={onToast}/>;
}
