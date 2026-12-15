// Pure rules for the owner console Settings page (A12). No I/O.
import { ProError } from './entitlements';

export const SWITCHES = [
  { key: 'proSignups', label: 'Pro sign-ups open', hint: 'Turn off to pause new upgrades', defaultOn: true },
  { key: 'manualPayments', label: 'Accept manual payments', hint: 'JazzCash, Easypaisa, bank transfer', defaultOn: false },
] as const;
export type SwitchKey = typeof SWITCHES[number]['key'];

export const isSwitchKey = (value: unknown): value is SwitchKey => SWITCHES.some(item => item.key === value);

/** A switch that was never saved has its default: Pro sign-ups start open, manual payments start off. */
export function switchStates(rows: readonly { key: string; enabled: boolean }[]): Record<SwitchKey, boolean> {
  const out = {} as Record<SwitchKey, boolean>;
  for (const item of SWITCHES) out[item.key] = rows.find(row => row.key === item.key)?.enabled ?? item.defaultOn;
  return out;
}

/** Checks `{ key, enabled }` from the console. */
export function validateSwitchRequest(body: unknown): { key: SwitchKey; enabled: boolean } {
  const value = body as { key?: unknown; enabled?: unknown } | null;
  if (!value || typeof value !== 'object' || !isSwitchKey(value.key) || typeof value.enabled !== 'boolean') {
    throw new ProError(400, 'INVALID_SWITCH', 'Choose a switch and whether it is on.');
  }
  return { key: value.key, enabled: value.enabled };
}

export const describeSwitch = (key: SwitchKey, enabled: boolean) =>
  `Turned ${SWITCHES.find(item => item.key === key)!.label} ${enabled ? 'on' : 'off'}`;

/** With sign-ups paused, someone who is not on Pro cannot start it. An owner who already has Pro (including a cancelled one resuming) is not blocked. */
export function signupsBlock(open: boolean, alreadyPro: boolean): ProError | null {
  return open || alreadyPro ? null : new ProError(503, 'SIGNUPS_PAUSED', 'New Pro sign-ups are paused for now. Try again later.');
}

const SENTENCES: Record<string, (details: string) => string> = {
  RECORD_PAYMENT: details => details || 'Recorded a payment',
  UPDATE_PLANS: details => 'Changed plans: ' + details,
  UPDATE_SWITCH: details => details,
  UPDATE_PAYMENT_DETAILS: details => 'Changed payment details: ' + details,
  SUSPEND_CLUB: details => details || 'Suspended a club',
  UNSUSPEND_CLUB: details => details || 'Reactivated a club',
  CREATE_CLUB: details => details || 'Created a club',
  DELETE_CLUB: details => details || 'Deleted a club',
  RESET_PASSWORD: details => details || 'Reset a password',
  UPDATE_TICKET: details => details || 'Updated a support request',
  VIEW_AS_OWNER: details => details || 'Viewed a club as owner',
  UPDATE_TERRITORY: details => details || 'Changed a territory',
  SET_LOCATION: details => details || 'Set a club position',
  SEND_ANNOUNCEMENT: details => details || 'Sent an announcement',
  SET_MIN_VERSION: details => details || 'Changed the oldest allowed app version',
  SUPPORT_REPLY: details => details || 'Replied to a support request',
  UPDATE_DISCOUNT: details => details || 'Changed a discount code',
  UPDATE_LEAD: details => details || 'Changed a lead',
};
/** One readable sentence for an audit row, whatever action wrote it. */
export function auditSentence(action: string, details: string): string {
  const make = SENTENCES[action];
  return make ? make(details) : details || action.toLowerCase().replace(/_/g, ' ');
}

const day = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Karachi', day: 'numeric', month: 'short' });
const time = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Karachi', hour: 'numeric', minute: '2-digit', hour12: true });
const dayKey = (ms: number) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi' }).format(ms);
/** "Today, 10:02 am", "Yesterday", or "12 Dec", in Karachi time. */
export function whenLabel(iso: string, now: number): string {
  const at = Date.parse(iso);
  if (!Number.isFinite(at)) return '';
  if (dayKey(at) === dayKey(now)) return 'Today, ' + time.format(at);
  if (dayKey(at) === dayKey(now - 86_400_000)) return 'Yesterday, ' + time.format(at);
  return day.format(at);
}
