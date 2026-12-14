// Pure rules behind the owner console Overview (A1). No I/O: the server reads rows, this turns them into the
// numbers on the screen. Every figure is derived from stored rows, nothing is hard-coded or estimated.
import {
  DEFAULT_PLANS, entitlementFor, paymentLateness,
  type Entitlement, type PlanConfig, type SubscriptionRecord,
} from './entitlements';

const DAY = 86_400_000;
const KARACHI_OFFSET = 5 * 3_600_000;
export const STALE_SYNC_DAYS = 7;
export const TRIAL_WARNING_DAYS = 7;
export const ATTENTION_LIMIT = 6;
export const CITY_LIMIT = 5;
export const PAYMENT_MONTHS = 6;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** One club on the platform: a website club or an extra Pro club. `ownerId` is null when no owner is linked. */
export interface AdminClubInput { id: string; name: string; city: string; ownerId: string | null; lastSync: string | null }
export interface AdminPaymentInput { receivedAt: string; amountRs: number }
export interface AdminOverviewInput {
  clubs: readonly AdminClubInput[]; subscriptions: readonly SubscriptionRecord[]; payments: readonly AdminPaymentInput[];
  plans?: readonly PlanConfig[];
}

export type ClubCategory = 'pro_monthly' | 'pro_yearly' | 'trial' | 'free';
export type AttentionKind = 'late_payment' | 'stale_sync' | 'trial_ending';
export interface AttentionItem { kind: AttentionKind; title: string; detail: string; ownerId: string | null; clubId: string | null }
export interface AdminOverview {
  /** Monthly recurring revenue in rupees: paying owners, yearly plans divided by 12. */
  mrrRs: number; payingOwners: number;
  clubs: { total: number; pro: number; trial: number; free: number };
  trialsEnding: number; cancelledThisMonth: number; cancelledShare: number | null;
  payments: { label: string; amountRs: number }[];
  cities: { name: string; clubs: number }[]; cityCount: number;
  planMix: { category: ClubCategory; label: string; clubs: number }[];
  attention: AttentionItem[]; attentionTotal: number;
}

/** A calendar month in Karachi time as a sortable number (year * 12 + month). */
const monthIndex = (ms: number) => {
  const d = new Date(ms + KARACHI_OFFSET);
  return d.getUTCFullYear() * 12 + d.getUTCMonth();
};
export const rs = (amount: number) => 'Rs ' + Math.round(amount).toLocaleString('en-US');

function categoryOf(entitlement: Entitlement | undefined): ClubCategory {
  if (!entitlement?.pro) return 'free';
  if (entitlement.trial) return 'trial';
  return entitlement.planKey === 'pro_yearly' ? 'pro_yearly' : 'pro_monthly';
}

/**
 * Monthly recurring revenue. A trial and a paused owner pay nothing; a yearly plan counts one twelfth of its price each
 * month. Overview and Revenue both use this so they can never disagree.
 */
export function recurringRevenue(entitlements: Iterable<Entitlement>) {
  let mrr = 0, paying = 0, monthly = 0, yearly = 0;
  for (const entitlement of entitlements) {
    if (!entitlement.pro || entitlement.trial) continue;
    paying++;
    if (entitlement.period === 'year') { yearly++; mrr += entitlement.priceRs / 12; } else { monthly++; mrr += entitlement.priceRs; }
  }
  return { mrr, paying, monthly, yearly };
}

export function buildAdminOverview(input: AdminOverviewInput, now: number): AdminOverview {
  const plans = input.plans ?? DEFAULT_PLANS;
  const subscriptions = new Map(input.subscriptions.map(sub => [sub.ownerId, sub]));
  const entitlements = new Map([...subscriptions].map(([id, sub]) => [id, entitlementFor(sub, plans, now)]));
  const entitlementOf = (ownerId: string | null) => (ownerId ? entitlements.get(ownerId) : undefined);

  const { mrr, paying } = recurringRevenue(entitlements.values());

  const thisMonth = monthIndex(now);
  const cancelled = input.subscriptions.filter(sub => sub.cancelledAt && monthIndex(Date.parse(sub.cancelledAt)) === thisMonth).length;
  const trialsEnding = [...entitlements.values()].filter(e => e.pro && e.trial && e.periodEnd
    && Date.parse(e.periodEnd) - now <= TRIAL_WARNING_DAYS * DAY && Date.parse(e.periodEnd) >= now).length;

  const received = new Map<number, number>();
  for (const payment of input.payments) {
    const at = Date.parse(payment.receivedAt);
    if (Number.isFinite(at)) received.set(monthIndex(at), (received.get(monthIndex(at)) ?? 0) + payment.amountRs);
  }
  const payments = Array.from({ length: PAYMENT_MONTHS }, (_, i) => {
    const index = thisMonth - (PAYMENT_MONTHS - 1 - i);
    return { label: MONTHS[((index % 12) + 12) % 12], amountRs: received.get(index) ?? 0 };
  });

  // Clubs take the state of their owner. A club with no owner or no live plan counts as Free.
  const mix = new Map<ClubCategory, number>([['pro_monthly', 0], ['pro_yearly', 0], ['trial', 0], ['free', 0]]);
  const cities = new Map<string, number>();
  for (const club of input.clubs) {
    const category = categoryOf(entitlementOf(club.ownerId));
    mix.set(category, (mix.get(category) ?? 0) + 1);
    const city = club.city.trim() || 'Not set';
    cities.set(city, (cities.get(city) ?? 0) + 1);
  }
  const ranked = [...cities].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));

  const firstClub = new Map<string, string>();
  for (const club of input.clubs) if (club.ownerId && !firstClub.has(club.ownerId)) firstClub.set(club.ownerId, club.name);
  const label = (ownerId: string) => firstClub.get(ownerId) ?? 'Owner ' + ownerId.slice(0, 6);

  const late: AttentionItem[] = [], trial: AttentionItem[] = [], stale: AttentionItem[] = [];
  for (const [ownerId, entitlement] of entitlements) {
    if (!entitlement.pro) continue; // already paused: nothing left to chase from this list
    const lateness = paymentLateness(entitlement, now);
    if (lateness) {
      const days = lateness.daysLate;
      late.push({ kind: 'late_payment', ownerId, clubId: null,
        title: label(ownerId) + ' payment is ' + (days === 0 ? 'due today' : days + (days === 1 ? ' day late' : ' days late')),
        detail: rs(entitlement.priceRs) + ' · ' + (entitlement.billedBy ?? 'Manual payment') });
    } else if (entitlement.pro && entitlement.trial && entitlement.periodEnd) {
      const left = Math.ceil((Date.parse(entitlement.periodEnd) - now) / DAY);
      if (left >= 0 && left <= TRIAL_WARNING_DAYS) trial.push({ kind: 'trial_ending', ownerId, clubId: null,
        title: label(ownerId) + ' trial ends ' + (left === 0 ? 'today' : 'in ' + left + (left === 1 ? ' day' : ' days')),
        detail: 'Follow up before Pro pauses' });
    }
  }
  for (const club of input.clubs) {
    const entitlement = entitlementOf(club.ownerId);
    if (!entitlement?.pro || !club.lastSync) continue;
    const days = Math.floor((now - Date.parse(club.lastSync)) / DAY);
    if (days >= STALE_SYNC_DAYS) stale.push({ kind: 'stale_sync', ownerId: club.ownerId, clubId: club.id,
      title: club.name + ' has not synced in ' + days + ' days', detail: club.city.trim() || 'City not set' });
  }
  const items = [...late.sort((a, b) => a.title.localeCompare(b.title)), ...stale, ...trial.sort((a, b) => a.title.localeCompare(b.title))];

  return {
    mrrRs: Math.round(mrr), payingOwners: paying,
    clubs: { total: input.clubs.length, pro: (mix.get('pro_monthly') ?? 0) + (mix.get('pro_yearly') ?? 0), trial: mix.get('trial') ?? 0, free: mix.get('free') ?? 0 },
    trialsEnding, cancelledThisMonth: cancelled,
    cancelledShare: paying + cancelled > 0 ? Math.round(cancelled / (paying + cancelled) * 1000) / 10 : null,
    payments,
    cities: ranked.slice(0, CITY_LIMIT).map(([name, clubs]) => ({ name, clubs })), cityCount: ranked.length,
    planMix: [
      { category: 'pro_monthly', label: plans.find(p => p.key === 'pro_monthly')?.name ?? 'Pro monthly', clubs: mix.get('pro_monthly') ?? 0 },
      { category: 'pro_yearly', label: plans.find(p => p.key === 'pro_yearly')?.name ?? 'Pro yearly', clubs: mix.get('pro_yearly') ?? 0 },
      { category: 'trial', label: 'Trial', clubs: mix.get('trial') ?? 0 },
      { category: 'free', label: 'Free', clubs: mix.get('free') ?? 0 },
    ],
    attention: items.slice(0, ATTENTION_LIMIT), attentionTotal: items.length,
  };
}
