// Discount codes: percentOff for a number of billing periods, applied by the owner and honoured when an administrator records a payment.
// Pure rules, no I/O. A subscription keeps the percentage it had when the code was applied, so editing or switching off a code later
// never changes what an owner already has.
import { ProError, type SubscriptionRecord } from './entitlements';

export interface DiscountCode { code: string; percentOff: number; periods: number; maxUses: number | null; used: number; active: boolean }
type Held = Pick<SubscriptionRecord, 'priceSnapshotRs' | 'discountCode' | 'discountPercent' | 'discountPeriodsLeft'> & { planKey?: SubscriptionRecord['planKey'] };

export const normalizeCode = (value: unknown) => (typeof value === 'string' ? value.trim().toUpperCase().replace(/\s+/g, '') : '');
const CODE_PATTERN = /^[A-Z0-9]{3,20}$/;

export function validateDiscount(body: unknown): { code: string; percentOff: number; periods: number; maxUses: number | null; active: boolean } {
  const value = body as Record<string, unknown> | null;
  if (!value || typeof value !== 'object') throw new ProError(400, 'INVALID_DISCOUNT', 'Send the code details.');
  const code = normalizeCode(value.code);
  if (!CODE_PATTERN.test(code)) throw new ProError(400, 'INVALID_CODE', 'A code is 3 to 20 letters and numbers.');
  const whole = (n: unknown, min: number, max: number, message: string) => {
    if (typeof n !== 'number' || !Number.isInteger(n) || n < min || n > max) throw new ProError(400, 'INVALID_DISCOUNT', message);
    return n;
  };
  // 99 at most: a payment of Rs 0 cannot be recorded, so a 100% code could never be used up and the owner's period would never extend.
  const percentOff = whole(value.percentOff, 1, 99, 'The discount must be a whole number from 1 to 99 percent.');
  const periods = whole(value.periods, 1, 24, 'It can cover 1 to 24 payments.');
  const maxUses = value.maxUses === null || value.maxUses === undefined || value.maxUses === '' ? null : whole(value.maxUses, 1, 100_000, 'Maximum uses must be a whole number, or empty for no limit.');
  return { code, percentOff, periods, maxUses, active: value.active === undefined ? true : value.active === true };
}

/** What the owner pays this time: the sign-up price less the discount while the code still covers payments. */
export function amountDue(sub: Held | null | undefined, fallbackRs = 0): number {
  if (!sub) return fallbackRs;
  return (sub.discountPeriodsLeft ?? 0) > 0 && (sub.discountPercent ?? 0) > 0
    ? Math.round(sub.priceSnapshotRs * (100 - (sub.discountPercent ?? 0)) / 100) : sub.priceSnapshotRs;
}

/** After a payment is recorded, one covered payment is used up. Nothing changes for a subscription with no discount. */
export function afterPayment(sub: Held | null | undefined): Partial<Pick<SubscriptionRecord, 'discountPercent' | 'discountPeriodsLeft'>> {
  const left = sub?.discountPeriodsLeft ?? 0;
  if (!sub || left <= 0) return sub && (sub.discountPercent !== undefined || sub.discountPeriodsLeft !== undefined) ? { discountPercent: sub.discountPercent ?? 0, discountPeriodsLeft: 0 } : {};
  return { discountPercent: left - 1 > 0 ? sub.discountPercent : 0, discountPeriodsLeft: left - 1 };
}

/** The note shown beside the amount while a discount is running, or null. */
export function discountNote(sub: Held | null | undefined): string | null {
  const left = sub?.discountPeriodsLeft ?? 0, percent = sub?.discountPercent ?? 0;
  if (!sub || left <= 0 || percent <= 0) return null;
  return `${percent}% off, ${left} ${left === 1 ? 'payment' : 'payments'} left`;
}

const NOT_VALID = () => new ProError(404, 'CODE_NOT_VALID', 'That code isn’t valid.');
/**
 * Whether an owner can apply this code now. Every refusal for a code that is missing, off or used up reads the same, so the answer
 * cannot be used to find out which codes exist.
 */
export function checkRedeem(code: DiscountCode | null, sub: Held | null): DiscountCode {
  if (!code || !code.active || (code.maxUses !== null && code.used >= code.maxUses)) throw NOT_VALID();
  if (!sub) throw new ProError(409, 'NO_PLAN', 'Choose a Pro plan before using a code.');
  if (sub.planKey === 'free') throw new ProError(409, 'NO_PLAN', 'Choose a Pro plan before using a code.');
  if ((sub.discountPeriodsLeft ?? 0) > 0) throw new ProError(409, 'DISCOUNT_ACTIVE', 'You already have a discount running. It has to finish before you add another.');
  if (sub.discountCode === code.code) throw new ProError(409, 'CODE_ALREADY_USED', 'You have already used this code.');
  return code;
}

export const describeDiscount = (row: Pick<DiscountCode, 'percentOff' | 'periods'>) =>
  `${row.percentOff}% off the next ${row.periods === 1 ? 'payment' : row.periods + ' payments'}`;
export const usedText = (row: Pick<DiscountCode, 'used' | 'maxUses'>) => (row.maxUses === null ? String(row.used) : `${row.used} of ${row.maxUses}`);
