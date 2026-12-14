import { createHmac, randomBytes } from 'node:crypto';
import { AccessError, hashPassword, verifyPassword } from './staff-auth';

export const isPin = (pin: unknown): pin is string => typeof pin === 'string' && /^\d{4}$/.test(pin);
const pepper = () => {
  const value = process.env.PIN_PEPPER;
  if (!value || value.length < 32) throw new AccessError(503, 'PIN_UNAVAILABLE', 'PIN sign-in is unavailable on this server.');
  return value;
};
const secretFor = (pin: string) => createHmac('sha256', pepper()).update('cue-staff-pin:' + pin).digest('hex');

export const hashPin = (pin: unknown) => {
  if (!isPin(pin)) throw new AccessError(400, 'INVALID_PIN', 'Enter exactly four digits.');
  return hashPassword(secretFor(pin));
};
export const verifyPin = async (pin: unknown, hash?: string | null) => {
  const valid = isPin(pin);
  const verified = await verifyPassword(secretFor(valid ? pin : 'invalid'), hash ?? undefined);
  return valid && verified;
};
export const randomStaffPassword = () => hashPassword(randomBytes(32).toString('base64url'));

export function pinFailure(count: number, until: Date | null, level: number, now: number, limit: number) {
  const failures = until ? 1 : count + 1;
  const locked = failures >= limit;
  return {
    pinFailures: failures,
    pinLockedUntil: locked ? new Date(now + Math.min(60, 5 * 2 ** Math.min(level, 4)) * 60_000) : null,
    pinLockLevel: locked ? Math.min(level + 1, 4) : level,
  };
}
export const clearPinFailures = { pinFailures: 0, pinLockedUntil: null, pinLockLevel: 0 };
