// DEVELOPMENT ONLY. Runs the real Pro service and the stub billing provider in memory, so the Pro
// screens can be used on a phone with no server. It is imported only behind the compile-time dev flag
// (see pro-api.ts), so it does not exist in release bundles. No network, no payment, nothing real.
import { StubProvider } from '../../../../src/core/billing';
import type { PlanConfig, SubscriptionRecord } from '../../../../src/core/entitlements';
import { createClub, InMemoryClubStore, type ClubDeps, type ProClubDto, type ProClubRecord } from '../../../../src/core/pro-clubs';
import { cancel as cancelService, InMemoryProStore, listPlans, restorePurchase, resume as resumeService, subscribe as subscribeService, type ProDeps } from '../../../../src/core/pro-service';

/** localStorage is the only copy, so removing this key (the dev Reset link) really resets the fake. */
export const fakeKey = (ownerId: string) => 'cue.pro.devfake.sub.v1.' + ownerId;

/** Each call rebuilds the store from storage, runs the real service, then saves the result back. */
async function run<T>(ownerId: string, action: (deps: ProDeps) => Promise<T>): Promise<T> {
  const store = new InMemoryProStore();
  try { const saved = localStorage.getItem(fakeKey(ownerId)); if (saved) await store.saveSubscription(JSON.parse(saved) as SubscriptionRecord); } catch { /* start fresh */ }
  const deps: ProDeps = { store, provider: new StubProvider(), now: () => Date.now() };
  try { return await action(deps); }
  finally { try { const sub = await store.subscription(ownerId); if (sub) localStorage.setItem(fakeKey(ownerId), JSON.stringify(sub)); } catch { /* the fake just forgets */ } }
}

export const fakeClubsKey = (ownerId: string) => 'cue.pro.devfake.clubs.v1.' + ownerId;
/** Registers a club with the real club rules (plan limit included) against the saved fake subscription. */
export async function registerClub(ownerId: string, club: { id: string; name: string; city: string; address: string }): Promise<ProClubDto> {
  const clubs = new InMemoryClubStore();
  try { for (const row of JSON.parse(localStorage.getItem(fakeClubsKey(ownerId)) ?? '[]') as ProClubRecord[]) await clubs.save(row); } catch { /* start fresh */ }
  try {
    return await run(ownerId, deps => createClub({ ...deps, clubs } as ClubDeps, ownerId, club));
  } finally { try { localStorage.setItem(fakeClubsKey(ownerId), JSON.stringify(await clubs.list(ownerId))); } catch { /* the fake just forgets */ } }
}

export const plans = async (): Promise<PlanConfig[]> => run('plans', deps => listPlans(deps));
export const subscribe = (ownerId: string, planKey: string) => run(ownerId, deps => subscribeService(deps, ownerId, { planKey }));
export const cancel = (ownerId: string, activeClubId?: string) => run(ownerId, deps => cancelService(deps, ownerId, activeClubId ? { activeClubId } : {}));
export const resume = (ownerId: string) => run(ownerId, deps => resumeService(deps, ownerId));
export const restore = (ownerId: string) => run(ownerId, deps => restorePurchase(deps, ownerId));
