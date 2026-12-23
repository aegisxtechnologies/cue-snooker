import { buildRevenue, monthWindow, planManualPayment, type PaymentRequest, type RevenueOwner } from '../core/admin-revenue';
import { amountDue } from '../core/discounts';
import { DEFAULT_PLANS, ProError } from '../core/entitlements';
import { loadClubRecords } from './admin-clubs';
import { loadSubscriptionData } from './admin-plans';
import { prisma } from './prisma';
import { createProStore } from './pro-store';

/** Club name and city for each owner (the first club by name when an owner has several). */
function ownersOf(records: Awaited<ReturnType<typeof loadClubRecords>>): RevenueOwner[] {
  const owners = new Map<string, RevenueOwner>();
  for (const club of records) if (club.ownerId && !owners.has(club.ownerId)) owners.set(club.ownerId, { ownerId: club.ownerId, club: club.name, city: club.city });
  return [...owners.values()];
}

/** Revenue figures for a month, plus the owners the Record payment dialog can pick. Super admin only. */
export async function adminRevenue(month: string | null, now = Date.now()) {
  const window = monthWindow(month, now);
  const [records, subscriptions, payments] = await Promise.all([
    loadClubRecords({ withState: false }), loadSubscriptionData(),
    prisma.proPayment.findMany({ where: { receivedAt: { gte: new Date(window.start), lt: new Date(window.end) } }, orderBy: { receivedAt: 'desc' }, take: 2000,
      select: { id: true, ownerSupabaseId: true, receivedAt: true, amountRs: true, method: true, reference: true } }),
  ]);
  const owners = ownersOf(records);
  const revenue = buildRevenue({
    subscriptions: subscriptions.records, plans: subscriptions.plans, owners, month,
    payments: payments.map(p => ({ id: p.id, ownerId: p.ownerSupabaseId, receivedAt: p.receivedAt.toISOString(), amountRs: p.amountRs, method: p.method, reference: p.reference })),
  }, now);
  const plans = subscriptions.plans ?? DEFAULT_PLANS;
  const price = (key: string) => plans.find(p => p.key === key)?.priceRs ?? 0;
  const bySub = new Map(subscriptions.records.map(sub => [sub.ownerId, sub]));
  const choices = owners.map(owner => {
    const sub = bySub.get(owner.ownerId);
    const planKey = sub && sub.planKey !== 'free' ? sub.planKey : 'pro_monthly';
    return { ownerId: owner.ownerId, club: owner.club, city: owner.city, planKey, amountRs: sub && sub.planKey === planKey ? amountDue(sub) : price(planKey),
      currentPeriodEnd: sub?.currentPeriodEnd ?? null };
  }).sort((a, b) => a.club.localeCompare(b.club));
  return { revenue, choices, plans: plans.filter(p => p.key !== 'free' && p.active).map(p => ({ key: p.key, name: p.name, period: p.period as 'month' | 'year', priceRs: p.priceRs })) };
}

const DUPLICATE_WINDOW_MS = 10 * 60_000;

/**
 * Stores one manual payment: the payment record, the extended subscription and the audit row, all or nothing.
 * The same owner, method, amount and date saved twice within ten minutes is refused, which covers a double click.
 */
export async function recordManualPayment(request: PaymentRequest, adminEmail: string, now = Date.now()) {
  const records = await loadClubRecords({ withState: false });
  const owner = records.find(club => club.ownerId === request.ownerId);
  return prisma.$transaction(async tx => {
    const store = createProStore(tx);
    const existing = await store.subscription(request.ownerId);
    if (!owner && !existing) throw new ProError(404, 'OWNER_NOT_FOUND', 'That club owner was not found.');
    const label = owner?.name ?? 'Owner ' + request.ownerId.slice(0, 6);
    const planned = planManualPayment(existing, await store.plans(), request, now, label);
    const repeat = await tx.proPayment.findFirst({ where: {
      ownerSupabaseId: request.ownerId, method: request.method, amountRs: request.amountRs, receivedAt: planned.payment.receivedAt,
      createdAt: { gte: new Date(now - DUPLICATE_WINDOW_MS) },
    }, select: { id: true } });
    if (repeat) throw new ProError(409, 'DUPLICATE_PAYMENT', 'This payment was just recorded.');
    await tx.proPayment.create({ data: { ...planned.payment, recordedBy: adminEmail } });
    await store.saveSubscription(planned.subscription);
    await tx.auditLog.create({ data: { actorEmail: adminEmail, action: 'RECORD_PAYMENT', details: planned.audit,
      targetClubId: owner?.source === 'website' ? owner.id : null } });
    return { subscription: planned.subscription, audit: planned.audit };
  }, { isolationLevel: 'Serializable' });
}
