import { prisma } from './prisma';
import type { ProStore } from '../core/pro-service';
import type { BillingProviderKey, PaymentDto, PlanConfig, PlanKey, SubscriptionRecord, SubStatus } from '../core/entitlements';

const iso = (date: Date | null) => (date ? date.toISOString() : null);
const METHOD_LABELS: Record<string, string> = { google_play: 'Google Play', jazzcash: 'JazzCash', easypaisa: 'Easypaisa', bank: 'Bank transfer', cash: 'Cash' };

/** Postgres-backed store (tables from prisma/pro.sql). Server only. */
export function createProStore(db: Pick<typeof prisma, 'proPlan' | 'proSubscription' | 'proPayment'>): ProStore {
  return {
    async plans(): Promise<PlanConfig[]> {
      const rows = await db.proPlan.findMany({ orderBy: { priceRs: 'asc' } });
      return rows.map(r => ({
        key: r.key as PlanKey, name: r.name, priceRs: r.priceRs, period: r.period as PlanConfig['period'],
        maxClubs: r.maxClubs, maxDevices: r.maxDevices, maxStaff: r.maxStaff, trialDays: r.trialDays, active: r.active,
      }));
    },
    async subscription(ownerId): Promise<SubscriptionRecord | null> {
      const r = await db.proSubscription.findUnique({ where: { ownerSupabaseId: ownerId } });
      if (!r) return null;
      return {
        ownerId: r.ownerSupabaseId, planKey: r.planKey as PlanKey, status: r.status as SubStatus, trialEndsAt: iso(r.trialEndsAt),
        currentPeriodEnd: iso(r.currentPeriodEnd), provider: r.provider as BillingProviderKey, providerLabel: r.providerLabel,
        providerRef: r.providerRef, priceSnapshotRs: r.priceSnapshotRs, discountCode: r.discountCode, discountPercent: r.discountPercent, discountPeriodsLeft: r.discountPeriodsLeft, activeClubId: r.activeClubId,
        cancelledAt: iso(r.cancelledAt), trialUsed: r.trialUsed, createdAt: r.createdAt.toISOString(),
      };
    },
    async saveSubscription(s) {
      const data = {
        planKey: s.planKey, status: s.status, trialEndsAt: s.trialEndsAt ? new Date(s.trialEndsAt) : null,
        currentPeriodEnd: s.currentPeriodEnd ? new Date(s.currentPeriodEnd) : null, provider: s.provider, providerLabel: s.providerLabel,
        providerRef: s.providerRef, priceSnapshotRs: s.priceSnapshotRs, discountCode: s.discountCode, discountPercent: s.discountPercent ?? 0, discountPeriodsLeft: s.discountPeriodsLeft ?? 0, activeClubId: s.activeClubId,
        cancelledAt: s.cancelledAt ? new Date(s.cancelledAt) : null, trialUsed: s.trialUsed, updatedAt: new Date(),
      };
      await db.proSubscription.upsert({ where: { ownerSupabaseId: s.ownerId }, create: { ownerSupabaseId: s.ownerId, createdAt: new Date(s.createdAt), ...data }, update: data });
    },
    async payments(ownerId): Promise<PaymentDto[]> {
      const rows = await db.proPayment.findMany({ where: { ownerSupabaseId: ownerId }, orderBy: { receivedAt: 'desc' }, take: 24 });
      return rows.map(r => ({ id: r.id, date: r.receivedAt.toISOString(), label: METHOD_LABELS[r.method] ?? r.method, amountRs: r.amountRs }));
    },
  };
}

export const prismaProStore = createProStore(prisma);
