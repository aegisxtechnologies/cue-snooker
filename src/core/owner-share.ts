// What a Free owner may choose to share with CueCloud, and how it is checked. Pure, so the phone and the server use the same rules.
// Only a club name, a city, an area and two counts are ever sent: never a customer name or a phone number.
import { ProError } from './entitlements';

const DAY = 86_400_000;

export interface ShareInput { clubName: string; city: string; area: string; tables: number; billsPerDay: number; appVersion: string }

/** The two counts the phone sends, worked out from its own records: tables, and bills per day over the last 7 days. */
export function shareCounts(data: { tables: readonly unknown[]; logs: readonly { timestamp: string }[] }, now: number): Pick<ShareInput, 'tables' | 'billsPerDay'> {
  const since = now - 7 * DAY;
  const recent = data.logs.filter(log => { const at = Date.parse(log.timestamp); return Number.isFinite(at) && at >= since && at <= now; }).length;
  return { tables: data.tables.length, billsPerDay: Math.round((recent / 7) * 10) / 10 };
}

const line = (value: unknown, max: number, what: string) => {
  const text = typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
  if (text.length > max || /[\u0000-\u001f<>]/.test(text)) throw new ProError(400, 'INVALID_SHARE', `${what} is too long or has characters that are not allowed.`);
  return text;
};

/** Checks `{ share: boolean, ...details }`. Turning sharing off needs no details. */
export function validateShare(body: unknown): { share: false } | ({ share: true } & ShareInput) {
  const value = body as Record<string, unknown> | null;
  if (!value || typeof value !== 'object' || typeof value.share !== 'boolean') throw new ProError(400, 'INVALID_SHARE', 'Say whether to share.');
  if (!value.share) return { share: false };
  const tables = value.tables, bills = value.billsPerDay;
  if (typeof tables !== 'number' || !Number.isInteger(tables) || tables < 0 || tables > 200) throw new ProError(400, 'INVALID_SHARE', 'The table count must be a whole number from 0 to 200.');
  if (typeof bills !== 'number' || !Number.isFinite(bills) || bills < 0 || bills > 5000) throw new ProError(400, 'INVALID_SHARE', 'Bills per day must be a number from 0 to 5,000.');
  const city = line(value.city, 60, 'The city');
  if (city.length < 2) throw new ProError(400, 'INVALID_SHARE', 'Add your city in Club settings before sharing.');
  return { share: true, clubName: line(value.clubName, 80, 'The club name'), city, area: line(value.area, 60, 'The area'), tables, billsPerDay: Math.round(bills * 10) / 10, appVersion: line(value.appVersion, 20, 'The app version') };
}
