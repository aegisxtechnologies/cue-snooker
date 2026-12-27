// The owner's activity trail: sign-ins, staff changes, devices and conflict reviews, worded for a person. Pure, so the phone
// and the website can share it and a test can pin the wording. Nothing secret is ever in an audit row, but only known keys are shown.

export const ACTIVITY_LABELS: Record<string, string> = {
  'login.succeeded': 'Signed in',
  'login.denied': 'Sign-in denied',
  'session.logout': 'Signed out',
  'session.revoked': 'Session revoked',
  'password.changed': 'Password changed',
  'password.change-denied': 'Password change denied',
  'staff.created': 'Staff account created',
  'staff.updated': 'Staff account updated',
  'owner.provisioned': 'First owner set up',
  'owner.recovered': 'Owner access recovered',
  'device.registered': 'Phone registered',
  'device.revoked': 'Phone signed out',
  'conflict.reviewed': 'Conflict review recorded',
  'conflict.retried': 'Reviewed change retried',
  'conflict.detected': 'Change held for review',
  'club.linked': 'Club linked to the cloud',
  'club.profile': 'Club name or city changed',
  'web.edit': 'Changed on the website',
  'shift.opened': 'Shift started',
  'shift.closed': 'Shift closed',
  'staff.removed': 'Staff member removed',
  'pin.succeeded': 'Signed in with a PIN',
  'pin.denied': 'PIN not accepted',
  'pin.locked': 'PIN sign-in locked',
};

export const activityLabel = (action: string): string => ACTIVITY_LABELS[action] ?? action.replace(/[._-]+/g, ' ').replace(/^./, c => c.toUpperCase());

const DETAIL_LABELS: Record<string, string> = {
  reason: 'Reason', name: 'Name', username: 'Username', role: 'Role', revision: 'Server revision',
  passwordReset: 'Password reset', administrator: 'CueCloud administrator', source: 'From',
  cashHandedOver: 'Cash handed over (Rs)', closedBy: 'Closed by', city: 'City',
};
const count = (value: unknown) => (Array.isArray(value) ? value.length : 0);
/** What a website edit did (its "kind"), in words. */
const EDIT_KINDS: Record<string, string> = {
  start: 'Started a table', stop: 'Stopped a table', log: 'Logged games', finance: 'Changed a bill (payment, refund, discount or correction)',
  customer: 'Named a customer on a bill', settings: 'Changed tables, rates or game times', handover: 'Handed a table to a phone',
};

/** The details of one audit row as one short line. Only keys listed here are shown; anything else is left out. */
export function activitySummary(details: unknown): string {
  if (!details || typeof details !== 'object' || Array.isArray(details)) return '';
  const row = details as Record<string, unknown>;
  const parts: string[] = [];
  for (const [key, value] of Object.entries(row)) {
    if (key === 'kind' && typeof value === 'string' && EDIT_KINDS[value]) parts.push(EDIT_KINDS[value]);
    else if (key === 'archivedIds') parts.push(`Kept the cloud copy: ${count(value)} ${count(value) === 1 ? 'change' : 'changes'}`);
    else if (key === 'retriedIds') parts.push(`Kept the phone's version: ${count(value)} ${count(value) === 1 ? 'change' : 'changes'}`);
    else if (key === 'before' || key === 'after') {
      const account = (value && typeof value === 'object' ? value : {}) as { role?: unknown; disabled?: unknown };
      if (typeof account.role === 'string') parts.push(`${key === 'before' ? 'Was' : 'Now'}: ${account.role}, ${account.disabled ? 'disabled' : 'active'}`);
    } else if (key in DETAIL_LABELS && (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean')) {
      parts.push(`${DETAIL_LABELS[key]}: ${typeof value === 'boolean' ? (value ? 'Yes' : 'No') : String(value).slice(0, 300)}`);
    }
  }
  return parts.join(' · ');
}

export interface ActivityEntry { id: string; at: string; label: string; by: string; phone: string | null; subject: string | null; summary: string }
export interface ClubActivity { entries: ActivityEntry[]; hasMore: boolean; last: string | null }
