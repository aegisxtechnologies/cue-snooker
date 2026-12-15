// Pure rules behind the owner console Revenue page (A7) and Record payment (A8). No I/O.
import { clubDay, csvCell, dayStart } from './accounting';
import { recurringRevenue, rs } from './admin-overview';
import { applyManualPayment } from './billing';
import { amountDue } from './discounts';
import {
  addPeriod, DEFAULT_PLANS, entitlementFor, OFFLINE_GRACE_DAYS, ProError, type PlanConfig, type PlanKey, type SubscriptionRecord,
} from './entitlements';

const DAY = 86_400_000;
export const MANUAL_METHODS = ['jazzcash', 'easypaisa', 'bank', 'cash'] as const;
export type ManualMethod = typeof MANUAL_METHODS[number];
export const METHOD_LABEL: Record<string, string> = { google_play: 'Google Play', jazzcash: 'JazzCash', easypaisa: 'Easypaisa', bank: 'Bank transfer', cash: 'Cash' };
export const RENEWING_DAYS = 7;
export const MAX_PAYMENT_RS = 1_000_000;
export const MAX_BACKDATE_DAYS = 400;
export const REFERENCE_MAX = 60;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export interface RevenuePayment { id: string; ownerId: string; receivedAt: string; amountRs: number; method: string; reference: string | null }
export interface RevenueOwner { ownerId: string; club: string; city: string }
export interface RevenueInput {
  subscriptions: readonly SubscriptionRecord[]; payments: readonly RevenuePayment[]; owners: readonly RevenueOwner[];
  plans?: readonly PlanConfig[]; month?: string | null;
}
export interface RevenueRow { key: string; kind: 'paid' | 'overdue'; date: string; ownerId: string; club: string; method: string; amountRs: number; paused: boolean }

/** A Karachi calendar month "YYYY-MM": its start, its end and the neighbours. Falls back to the current month for anything else. */
export function monthWindow(month: string | null | undefined, now: number) {
  const current = clubDay(now).slice(0, 7);
  const valid = typeof month === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(month) && month <= current && month >= '2024-01';
  const key = valid ? month! : current;
  const [year, number] = key.split('-').map(Number);
  const shift = (offset: number) => { const index = year * 12 + (number - 1) + offset; return `${Math.floor(index / 12)}-${String(index % 12 + 1).padStart(2, '0')}`; };
  const next = shift(1);
  return { key, current: key === current, label: MONTHS[number - 1] + ' ' + year, start: dayStart(key + '-01'), end: dayStart(next + '-01'),
    previous: key > '2024-01' ? shift(-1) : null, next: next <= current ? next : null };
}

export function buildRevenue(input: RevenueInput, now: number) {
  const plans = input.plans ?? DEFAULT_PLANS;
  const window = monthWindow(input.month, now);
  const club = new Map(input.owners.map(owner => [owner.ownerId, owner.club]));
  const label = (ownerId: string) => club.get(ownerId) ?? 'Owner ' + ownerId.slice(0, 6);
  const entitlements = new Map(input.subscriptions.map(sub => [sub.ownerId, entitlementFor(sub, plans, now)]));
  const { mrr, monthly, yearly } = recurringRevenue(entitlements.values());
  const subscriptionOf = new Map(input.subscriptions.map(sub => [sub.ownerId, sub]));

  const inMonth = input.payments.filter(p => { const at = Date.parse(p.receivedAt); return at >= window.start && at < window.end; });
  const collected = inMonth.reduce((total, p) => total + p.amountRs, 0);

  // Overdue: a manually billed owner whose paid period ended and who has not paid again, even once Pro has paused.
  const overdue = input.subscriptions.filter(sub => sub.provider === 'manual' && sub.planKey !== 'free' && (sub.status === 'active' || sub.status === 'past_due')
    && !!sub.currentPeriodEnd && Date.parse(sub.currentPeriodEnd) < now);
  const rows: RevenueRow[] = [
    ...(window.current ? overdue.map((sub): RevenueRow => ({ key: 'overdue-' + sub.ownerId, kind: 'overdue', date: sub.currentPeriodEnd!, ownerId: sub.ownerId, club: label(sub.ownerId),
      method: sub.providerLabel ?? 'Manual payment', amountRs: amountDue(sub), paused: Date.parse(sub.currentPeriodEnd!) + OFFLINE_GRACE_DAYS * DAY <= now })) : []),
    ...inMonth.map((p): RevenueRow => ({ key: p.id, kind: 'paid', date: p.receivedAt, ownerId: p.ownerId, club: label(p.ownerId), method: METHOD_LABEL[p.method] ?? p.method, amountRs: p.amountRs, paused: false })),
  ].sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'overdue' ? -1 : 1) || b.date.localeCompare(a.date) || a.key.localeCompare(b.key));

  const byMethod = new Map<string, number>();
  for (const p of inMonth) byMethod.set(p.method, (byMethod.get(p.method) ?? 0) + p.amountRs);
  const methodMix = [...byMethod].map(([method, amount]) => ({ method, label: METHOD_LABEL[method] ?? method, amountRs: amount, share: Math.round(amount / collected * 100) }))
    .sort((a, b) => b.amountRs - a.amountRs || a.label.localeCompare(b.label));

  const renewing = [...entitlements].filter(([, e]) => e.pro && !e.trial && !e.cancelScheduled && e.periodEnd
    && Date.parse(e.periodEnd) >= now && Date.parse(e.periodEnd) - now <= RENEWING_DAYS * DAY)
    .map(([ownerId, e]) => ({ ownerId, club: label(ownerId), date: e.periodEnd!, amountRs: amountDue(subscriptionOf.get(ownerId), e.priceRs), manual: e.provider === 'manual' }))
    .sort((a, b) => a.date.localeCompare(b.date) || a.club.localeCompare(b.club));

  return { window, mrrRs: Math.round(mrr), monthly, yearly, runRateRs: Math.round(mrr) * 12, collectedRs: collected, paymentCount: inMonth.length,
    overdue: { rs: overdue.reduce((total, sub) => total + amountDue(sub), 0), owners: overdue.length }, rows, methodMix, renewing };
}
export type Revenue = ReturnType<typeof buildRevenue>;

export function revenueCsv(revenue: Revenue) {
  const table = [['Date (UTC)', 'Status', 'Club', 'Method', 'Amount (PKR)'],
    ...revenue.rows.map(row => [row.date, row.kind === 'paid' ? 'Paid' : row.paused ? 'Overdue, Pro paused' : 'Overdue', row.club, row.method, row.amountRs])];
  return '﻿' + table.map(line => line.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

// ---- Record payment (A8) ----
export interface PaymentRequest { ownerId: string; planKey: PlanKey; method: ManualMethod; amountRs: number; receivedDay: string; reference: string | null }

const refuse = (code: string, message: string) => new ProError(400, code, message);
export function validatePaymentRequest(body: unknown, now: number): PaymentRequest {
  if (!body || typeof body !== 'object') throw refuse('INVALID_PAYMENT', 'Send the payment details.');
  const { ownerId, planKey, method, amountRs, receivedDay, reference } = body as Record<string, unknown>;
  if (typeof ownerId !== 'string' || !/^[0-9a-f-]{8,64}$/i.test(ownerId)) throw refuse('INVALID_OWNER', 'Choose which club is paying.');
  if (planKey !== 'pro_monthly' && planKey !== 'pro_yearly') throw refuse('INVALID_PLAN', 'Choose Pro monthly or Pro yearly.');
  if (typeof method !== 'string' || !MANUAL_METHODS.includes(method as ManualMethod)) throw refuse('INVALID_METHOD', 'Choose JazzCash, Easypaisa, Bank transfer or Cash.');
  if (typeof amountRs !== 'number' || !Number.isInteger(amountRs) || amountRs < 1 || amountRs > MAX_PAYMENT_RS) throw refuse('INVALID_AMOUNT', 'Enter the amount in whole rupees, up to Rs 1,000,000.');
  if (typeof receivedDay !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(receivedDay) || clubDay(dayStart(receivedDay)) !== receivedDay) throw refuse('INVALID_DATE', 'Enter the date the payment arrived.');
  if (receivedDay > clubDay(now)) throw refuse('FUTURE_DATE', 'The payment date cannot be in the future.');
  if (dayStart(clubDay(now)) - dayStart(receivedDay) > MAX_BACKDATE_DAYS * DAY) throw refuse('OLD_DATE', 'That date is more than 400 days ago.');
  let ref: string | null = null;
  if (reference !== undefined && reference !== null && reference !== '') {
    if (typeof reference !== 'string') throw refuse('INVALID_REFERENCE', 'The reference must be text.');
    ref = reference.trim();
    // eslint-disable-next-line no-control-regex
    if (ref.length > REFERENCE_MAX || /[\u0000-\u001f\u007f]/.test(ref)) throw refuse('INVALID_REFERENCE', 'The reference can be up to 60 letters and numbers.');
    if (!ref) ref = null;
  }
  return { ownerId, planKey, method: method as ManualMethod, amountRs, receivedDay, reference: ref };
}

/** The moment stored for a payment: noon in Karachi on the chosen day, never later than now. */
export const receivedAtFor = (day: string, now: number) => Math.min(Date.parse(day + 'T12:00:00+05:00'), now);

/** When Pro will run until once this payment is recorded. The screen shows it before saving; the server uses the same rule. */
export function nextPeriodEnd(currentPeriodEnd: string | null, period: 'month' | 'year', receivedAt: number) {
  const end = currentPeriodEnd ? Date.parse(currentPeriodEnd) : 0;
  return new Date(addPeriod(Math.max(receivedAt, Number.isFinite(end) ? end : 0), period)).toISOString();
}

/** Everything the server writes for one recorded payment. Pure, so it can be tested; the caller stores it in one transaction. */
export function planManualPayment(existing: SubscriptionRecord | null, plans: readonly PlanConfig[], request: PaymentRequest, now: number, clubLabel: string) {
  const plan = plans.find(p => p.key === request.planKey);
  if (!plan || !plan.active || plan.period === 'none') throw refuse('INVALID_PLAN', 'That plan is not available.');
  const receivedAt = receivedAtFor(request.receivedDay, now);
  const subscription = applyManualPayment(request.ownerId, existing, plan, { receivedAt, methodLabel: METHOD_LABEL[request.method], reference: request.reference });
  const payment = { ownerSupabaseId: request.ownerId, method: request.method, amountRs: request.amountRs, receivedAt: new Date(receivedAt), reference: request.reference,
    periodStart: new Date(existing?.currentPeriodEnd && Date.parse(existing.currentPeriodEnd) > receivedAt ? existing.currentPeriodEnd : receivedAt),
    periodEnd: new Date(subscription.currentPeriodEnd!) };
  const until = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Karachi', day: 'numeric', month: 'short', year: 'numeric' }).format(payment.periodEnd);
  // The audit text names the club, amount and method. It leaves out the reference and any contact details.
  return { subscription, payment, audit: `Recorded ${rs(request.amountRs)} (${METHOD_LABEL[request.method]}) for ${clubLabel} · Pro runs until ${until}` };
}
