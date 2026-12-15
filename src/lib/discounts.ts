import { amountDue, checkRedeem, describeDiscount, normalizeCode, validateDiscount, type DiscountCode } from '../core/discounts';
import { ProError } from '../core/entitlements';
import { prisma } from './prisma';
import { createProStore } from './pro-store';

const toCode = (row: { code: string; percentOff: number; periods: number; maxUses: number | null; used: number; active: boolean }): DiscountCode => ({
  code: row.code, percentOff: row.percentOff, periods: row.periods, maxUses: row.maxUses, used: row.used, active: row.active });

/** Every code for the Plans page. Super admin only. */
export async function adminDiscounts(): Promise<DiscountCode[]> {
  return (await prisma.consoleDiscount.findMany({ orderBy: [{ active: 'desc' }, { createdAt: 'desc' }], take: 200 })).map(toCode);
}

export async function createDiscount(body: unknown, adminEmail: string) {
  const input = validateDiscount(body);
  const message = `Created discount code ${input.code}: ${describeDiscount(input).toLowerCase()}`;
  try {
    await prisma.$transaction(async tx => {
      await tx.consoleDiscount.create({ data: { ...input, createdBy: adminEmail } });
      await tx.auditLog.create({ data: { actorEmail: adminEmail, action: 'UPDATE_DISCOUNT', details: message } });
    });
  } catch (error) {
    if ((error as { code?: string }).code === 'P2002') throw new ProError(409, 'CODE_EXISTS', 'That code already exists.');
    throw error;
  }
  return { message };
}

export async function setDiscountActive(body: unknown, adminEmail: string) {
  const value = body as { code?: unknown; active?: unknown } | null;
  const code = normalizeCode(value?.code);
  if (!code || typeof value?.active !== 'boolean') throw new ProError(400, 'INVALID_DISCOUNT', 'Choose a code and whether it is on.');
  const active = value.active;
  return prisma.$transaction(async tx => {
    const row = await tx.consoleDiscount.findUnique({ where: { code } });
    if (!row) throw new ProError(404, 'CODE_NOT_FOUND', 'That code was not found.');
    if (row.active === active) return { message: `${code} is already ${active ? 'on' : 'off'}` };
    await tx.consoleDiscount.update({ where: { code }, data: { active } });
    const message = `Turned discount code ${code} ${active ? 'on' : 'off'}`;
    await tx.auditLog.create({ data: { actorEmail: adminEmail, action: 'UPDATE_DISCOUNT', details: message } });
    return { message };
  });
}

/**
 * An owner applies a code to their own subscription. One serializable transaction checks the code, counts the use and stores
 * the percentage on the subscription, so two owners cannot both take the last use and one owner cannot apply it twice.
 */
export async function redeemDiscount(ownerId: string, body: unknown) {
  const code = normalizeCode((body as { code?: unknown } | null)?.code);
  if (!code || code.length > 20) throw new ProError(404, 'CODE_NOT_VALID', 'That code isn’t valid.');
  // Concurrent redemptions can make Postgres abort one Serializable transaction (P2034); that is a conflict, not a refusal, so retry it.
  for (let attempt = 0; ; attempt++) {
    try {
      return await prisma.$transaction(async tx => {
        const store = createProStore(tx);
        const [row, sub] = await Promise.all([tx.consoleDiscount.findUnique({ where: { code } }), store.subscription(ownerId)]);
        const accepted = checkRedeem(row ? toCode(row) : null, sub);
        // The primary key (code, owner) refuses a second use of the same code by the same owner.
        await tx.consoleDiscountRedemption.create({ data: { code, ownerSupabaseId: ownerId } });
        await tx.consoleDiscount.update({ where: { code }, data: { used: { increment: 1 } } });
        const next = { ...sub!, discountCode: code, discountPercent: accepted.percentOff, discountPeriodsLeft: accepted.periods };
        await store.saveSubscription(next);
        return { amountRs: amountDue(next), description: describeDiscount(accepted) };
      }, { isolationLevel: 'Serializable' });
    } catch (error) {
      const failure = (error as { code?: string }).code;
      if (failure === 'P2002') throw new ProError(409, 'CODE_ALREADY_USED', 'You have already used this code.');
      if (failure === 'P2034' && attempt < 2) continue;
      throw error;
    }
  }
}
