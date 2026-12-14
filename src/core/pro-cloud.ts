import { clubDay } from './accounting';
import { ProError } from './entitlements';

export interface CloudBackup {
  id: string;
  kind: 'auto' | 'manual' | 'pre_restore';
  createdAt: string;
  revision: number;
  sizeBytes: number;
  billCount: number;
  dayCount: number;
}

export interface SummaryRecipient {
  id: string;
  name: string;
  phone: string;
  consent: boolean;
}
export interface SummarySettings {
  enabled: boolean;
  revision: number;
  sendAt: string;
  sales: boolean;
  tables: boolean;
  shifts: boolean;
  recipients: SummaryRecipient[];
}

export const defaultSummary = (): SummarySettings => ({
  enabled: false, revision: 0, sendAt: '23:30', sales: true, tables: true, shifts: false, recipients: [],
});

export function summaryPhone(value: unknown) {
  const phone = typeof value === 'string' ? value.replace(/[\s()-]/g, '') : '';
  const normalized = /^03\d{9}$/.test(phone) ? '+92' + phone.slice(1) : phone;
  if (!/^\+[1-9]\d{7,14}$/.test(normalized)) throw new ProError(400, 'INVALID_PHONE', 'Enter a WhatsApp number with its country code.');
  return normalized;
}

export function validateSummary(input: Record<string, unknown>): SummarySettings {
  if (typeof input.revision !== 'number' || !Number.isSafeInteger(input.revision) || input.revision < 0 ||
      typeof input.enabled !== 'boolean' || typeof input.sendAt !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(input.sendAt) ||
      typeof input.sales !== 'boolean' || typeof input.tables !== 'boolean' || typeof input.shifts !== 'boolean' ||
      !Array.isArray(input.recipients) || input.recipients.length > 10) {
    throw new ProError(400, 'INVALID_SUMMARY', 'Check the summary time, options and recipients.');
  }
  const recipients = input.recipients.map((row: unknown): SummaryRecipient => {
    if (!row || typeof row !== 'object') throw new ProError(400, 'INVALID_RECIPIENT', 'Enter a recipient name and number.');
    const { id, name, phone, consent } = row as Partial<SummaryRecipient>;
    if (typeof id !== 'string' || !/^[a-zA-Z0-9-]{1,64}$/.test(id) || typeof name !== 'string' ||
        name.trim().length < 2 || name.trim().length > 80 || typeof consent !== 'boolean') {
      throw new ProError(400, 'INVALID_RECIPIENT', 'Enter a recipient name and number.');
    }
    return { id, name: name.trim(), phone: summaryPhone(phone), consent };
  });
  if (new Set(recipients.map(row => row.phone)).size !== recipients.length || new Set(recipients.map(row => row.id)).size !== recipients.length) {
    throw new ProError(400, 'DUPLICATE_RECIPIENT', 'Each WhatsApp number can appear once.');
  }
  if (input.enabled && (!recipients.some(row => row.consent) || !(input.sales || input.tables || input.shifts))) {
    throw new ProError(400, 'INCOMPLETE_SUMMARY', 'Choose what to include and confirm at least one recipient agreed to receive it.');
  }
  return { enabled: input.enabled, revision: input.revision, sendAt: input.sendAt, sales: input.sales, tables: input.tables, shifts: input.shifts, recipients };
}

/** Jobs can run repeatedly. The local day is the idempotency key. */
export function dueClubDay(now: number, time: string) {
  const day = clubDay(now);
  const due = Date.parse(day + 'T' + time + ':00+05:00');
  return now >= due ? day : null;
}
