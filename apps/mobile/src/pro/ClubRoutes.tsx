// The several-clubs screens. Only reached by a Pro owner, and only after the Pro gate said yes.
import { useState } from 'react';
import type { State } from '../../../../src/core/club-sync';
import type { ClubSnapshot } from '../club-repository';
import AddClub from './AddClub';
import ClubsOverview from './ClubsOverview';
import ClubSwitcher from './ClubSwitcher';
import MyClubs from './MyClubs';
import { ensureFirstClub, readClubs, syncCurrent } from './club-registry';

export interface ClubArea {
  account: { userId: string; email: string; clubName: string; city?: string; address?: string };
  data: ClubSnapshot; openDb: string; now: number; limit: number;
}

/** `mode` picks the screen: the switcher sheet over the board, the overview, or the settings screens (list and add). */
export default function ClubRoutes({ area, mode, area2, onNavigate, onToast, onClose }: {
  area: ClubArea; mode: 'switcher' | 'overview' | 'settings'; area2?: string;
  onNavigate: (path: string) => void; onToast: (message: string) => void; onClose?: () => void;
}) {
  const { account, data, openDb, now, limit } = area;
  const profile = { name: account.clubName, city: account.city ?? '', address: account.address ?? '' };
  const load = () => syncCurrent(account.userId, ensureFirstClub(account.userId, profile, now, undefined, openDb), openDb, profile);
  const [clubs, setClubs] = useState(load);
  const reload = () => setClubs(syncCurrent(account.userId, readClubs(account.userId), openDb, profile));
  const state = data as unknown as State;
  if (mode === 'switcher') return <ClubSwitcher ownerId={account.userId} clubs={clubs} openDb={openDb} openState={state} now={now} onClose={onClose ?? (() => undefined)} onNavigate={onNavigate}/>;
  if (mode === 'overview') return <ClubsOverview ownerId={account.userId} clubs={clubs} openDb={openDb} openState={state} now={now} onNavigate={onNavigate}/>;
  if (area2 === 'add') return <AddClub account={account} clubs={clubs} openDb={openDb} openData={data} limit={limit} now={now} onNavigate={onNavigate}/>;
  return <MyClubs ownerId={account.userId} clubs={clubs} openDb={openDb} openState={state} limit={limit} now={now} onChanged={reload} onNavigate={onNavigate} onToast={onToast}/>;
}
