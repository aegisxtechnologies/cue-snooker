// DEVELOPMENT ONLY. Runs the real Pro service and the stub billing provider in memory, so the Pro
// screens can be used on a phone with no server. It is imported only behind the compile-time dev flag
// (see pro-api.ts), so it does not exist in release bundles. No network, no payment, nothing real.
import { StubProvider } from '../../../../src/core/billing';
import type { PlanConfig, SubscriptionRecord } from '../../../../src/core/entitlements';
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

export const plans = async (): Promise<PlanConfig[]> => run('plans', deps => listPlans(deps));
export const subscribe = (ownerId: string, planKey: string) => run(ownerId, deps => subscribeService(deps, ownerId, { planKey }));
export const cancel = (ownerId: string, activeClubId?: string) => run(ownerId, deps => cancelService(deps, ownerId, activeClubId ? { activeClubId } : {}));
export const resume = (ownerId: string) => run(ownerId, deps => resumeService(deps, ownerId));
export const restore = (ownerId: string) => run(ownerId, deps => restorePurchase(deps, ownerId));
