// Every Pro screen lives behind this one lazily loaded module. The Free app never imports it at
// start-up (see main.tsx), so a Free phone does no Pro work and makes no network call.
import { useState } from 'react';
import type { Entitlement } from '../../../../src/core/entitlements';
import { cacheIsPro } from '../../../../src/core/entitlements';
import type { ClubSnapshot } from '../club-repository';
import { readProCache } from '../pro-gate';
import Billing from './Billing';
import ClubRoutes from './ClubRoutes';
import { readClubs, visibleClubs } from './club-registry';
import ProSettings from './ProSettings';
import ProUpgrade from './ProUpgrade';
import ProWelcome from './ProWelcome';

interface Props {
  account: { userId: string; email: string; clubName: string; city?: string; address?: string };
  /** The path after /settings, for example ['pro', 'billing']. Empty is the Pro settings hub. */
  sub: string[];
  /** What to draw: the Settings area (default), the "Switch club" sheet over the board, or the all-clubs overview. */
  mode?: 'settings' | 'switcher' | 'overview';
  /** The club that is open: its saved data and the database it lives in. */
  data: ClubSnapshot; openDb: string; now: number;
  onNavigate: (path: string) => void;
  onToast: (message: string) => void;
  /** Called after the cached entitlement changed, so the shell re-reads it. */
  onEntitlement: () => void;
  onClose?: () => void;
}

export default function ProRoutes({ account, sub, mode = 'settings', data, openDb, now, onNavigate, onToast, onEntitlement, onClose }: Props) {
  const [, bump] = useState(0);
  const cache = readProCache(account.userId);
  const entitlement = cache?.entitlement;
  const active = cacheIsPro(cache, Date.now());
  const changed = (_: Entitlement) => { bump(n => n + 1); onEntitlement(); };
  const [, area] = sub;
  if (active && entitlement && (mode !== 'settings' || sub[0] === 'clubs')) {
    return <ClubRoutes area={{ account, data, openDb, now, limit: entitlement.limits.clubs }} mode={mode === 'settings' ? 'settings' : mode} area2={area} onNavigate={onNavigate} onToast={onToast} onClose={onClose}/>;
  }
  if (mode !== 'settings') return null;
  if (sub[0] !== 'pro') {
    if (!active || !entitlement) return null;
    return <ProSettings clubName={account.clubName} email={account.email} entitlement={entitlement} clubCount={Math.max(1, visibleClubs(readClubs(account.userId)).length)} onNavigate={onNavigate}/>;
  }
  if (!active || !entitlement) {
    return <ProUpgrade account={account} paused={entitlement?.state === 'paused'} keptClubId={entitlement?.activeClubId} onNavigate={onNavigate} onEntitlement={changed}/>;
  }
  if (area === 'welcome') return <ProWelcome clubName={account.clubName} onDone={() => onNavigate('/settings')}/>;
  return <Billing account={account} entitlement={entitlement} cancelOpen={area === 'cancel'} onNavigate={onNavigate} onEntitlement={changed} onToast={onToast}/>;
}
