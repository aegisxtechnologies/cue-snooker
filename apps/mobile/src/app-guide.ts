// The first-time tour: what it says, who gets it, and the flag that keeps it from ever coming back once it is closed.
// Nothing here needs a network or a server. The flag lives on this phone, per person, like the starter tables.

export interface GuideStep {
  id: string;
  title: string;
  body: string;
  /** CSS selector of the thing to highlight. When it is not on screen the card simply sits in the middle. */
  target?: string;
  /** Bottom tab this step is about. A person who cannot see that tab does not get the step. */
  tab?: string;
}

const tab = (path: string) => `.club-nav a[href="#${path}"]`;

const STEPS: readonly GuideStep[] = [
  { id: 'tables', title: 'Your tables', target: '.tb-card', body: 'Each card is one table. Tap Start on an idle table, pick the game, and its timer begins.' },
  { id: 'bill', title: 'Log games, then stop', body: 'When a game ends, tap the running table to log the games and stop it. That makes the bill. A table past its time turns red.' },
  { id: 'history', title: 'History', tab: '/log', target: tab('/log'), body: 'Every bill you make is listed here. Tap one to see its details.' },
  { id: 'reports', title: 'Reports', tab: '/reports', target: tab('/reports'), body: 'See games and sales by day, so you know how the club is doing.' },
  { id: 'settings', title: 'Settings', tab: '/settings', target: tab('/settings'), body: 'Set your rates first so bills add up. You can also add or rename tables and change game times here.' },
];

/** The steps this person can use: a step about a tab they cannot see is dropped. */
export function guideSteps(visibleTabs: readonly string[]): GuideStep[] {
  return STEPS.filter(step => !step.tab || visibleTabs.includes(step.tab));
}

type Store = Pick<Storage, 'getItem' | 'setItem'>;
export const guideKey = (id: string) => 'cue.guide.' + id;

// Closed in this session even if the phone refuses to save the flag, so a full or blocked store never brings it back.
const closedThisSession = new Set<string>();

const phoneStore = (): Store | undefined => { try { return typeof localStorage === 'undefined' ? undefined : localStorage; } catch { return undefined; } };

/**
 * True when this person should be shown the tour on their own: they have never closed it, and they are new.
 * An owner whose club already has games is not new (an update must not greet a running club with a tour).
 * A staff member is new to the app even in an established club. If storage cannot be read, the answer is
 * no: a tour that cannot remember it was closed would nag forever.
 */
export function guideDue(who: { id: string; staff: boolean; hasHistory: boolean }, store: Store | undefined = phoneStore()): boolean {
  if (!who.id || closedThisSession.has(who.id)) return false;
  if (!who.staff && who.hasHistory) return false;
  if (!store) return false;
  try { return store.getItem(guideKey(who.id)) === null; } catch { return false; }
}

/** Every way out of the tour (Skip, the close button, tapping outside, Escape, the Android Back button, Done) ends up here. */
export function markGuideDone(id: string, store: Store | undefined = phoneStore()): void {
  closedThisSession.add(id);
  try { store?.setItem(guideKey(id), '1'); } catch { /* the session memory above still holds */ }
}
