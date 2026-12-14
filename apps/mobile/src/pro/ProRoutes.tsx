// Every Pro screen lives behind this one lazily loaded module. The Free app never imports it at
// start-up (see main.tsx), so a Free phone does no Pro work and makes no network call.
import { useState } from 'react';
import type { Entitlement } from '../../../../src/core/entitlements';
import { cacheIsPro } from '../../../../src/core/entitlements';
import { readProCache } from '../pro-gate';
import Billing from './Billing';
import ProSettings from './ProSettings';
import ProUpgrade from './ProUpgrade';
import ProWelcome from './ProWelcome';

interface Props {
  account: { userId: string; email: string; clubName: string };
  /** The path after /settings, for example ['pro', 'billing']. Empty is the Pro settings hub. */
  sub: string[];
  onNavigate: (path: string) => void;
  onToast: (message: string) => void;
  /** Called after the cached entitlement changed, so the shell re-reads it. */
  onEntitlement: () => void;
}

export default function ProRoutes({ account, sub, onNavigate, onToast, onEntitlement }: Props) {
  const [, bump] = useState(0);
  const cache = readProCache(account.userId);
  const entitlement = cache?.entitlement;
  const active = cacheIsPro(cache, Date.now());
  const changed = (_: Entitlement) => { bump(n => n + 1); onEntitlement(); };
  const [, area] = sub;
  if (sub[0] !== 'pro') return active && entitlement ? <ProSettings clubName={account.clubName} email={account.email} entitlement={entitlement} onNavigate={onNavigate}/> : null;
  if (!active || !entitlement) {
    return <ProUpgrade account={account} paused={entitlement?.state === 'paused'} onNavigate={onNavigate} onEntitlement={changed}/>;
  }
  if (area === 'welcome') return <ProWelcome clubName={account.clubName} onDone={() => onNavigate('/settings')}/>;
  return <Billing account={account} entitlement={entitlement} cancelOpen={area === 'cancel'} onNavigate={onNavigate} onEntitlement={changed} onToast={onToast}/>;
}
