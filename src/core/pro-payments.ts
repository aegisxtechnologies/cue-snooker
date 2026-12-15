// Manual payment details (Easypaisa, JazzCash, bank transfer). Pure rules, no I/O: the server, the tests and
// the owner console share this file. The payment numbers themselves live ONLY in the server database
// (see prisma/pro.sql); nothing here, and nothing in the app bundle, contains a real number.
// The phone imports only ./pro-payment-format (and types from here), never the rules below.
import { amountDue, discountNote } from './discounts';
import { ProError, type PaymentDto } from './entitlements';
import { normalizeIban, normalizePkMobile } from './pro-payment-format';
import { validOwner, type ProDeps } from './pro-service';

export * from './pro-payment-format';

export const PAYMENT_METHOD_KEYS = ['easypaisa', 'jazzcash', 'bank'] as const;
export type PaymentMethodKey = typeof PAYMENT_METHOD_KEYS[number];

export interface WalletSetting { enabled: boolean; number: string; title: string }
export interface BankSetting { enabled: boolean; bank: string; title: string; iban: string }
export interface PaymentSettings {
  /** The WhatsApp number that receives payment screenshots (03XXXXXXXXX). */
  whatsappNumber: string;
  /** Message the club sends. Only {amount}, {club} and {code} are allowed, at most 300 characters. */
  messageTemplate: string;
  easypaisa: WalletSetting; jazzcash: WalletSetting; bank: BankSetting;
}
export const MESSAGE_TEMPLATE_MAX = 300;
export const DEFAULT_MESSAGE_TEMPLATE = 'Hi, I paid Rs {amount} for {club}. Code {code}.';
export const emptyPaymentSettings = (): PaymentSettings => ({
  whatsappNumber: '', messageTemplate: DEFAULT_MESSAGE_TEMPLATE,
  easypaisa: { enabled: false, number: '', title: '' }, jazzcash: { enabled: false, number: '', title: '' },
  bank: { enabled: false, bank: '', title: '', iban: '' },
});

// ---- validation (used by the owner console when saving; Phase 7) ----------------------------------------------

/** Null when the template is fine, otherwise the reason. */
export function templateProblem(value: unknown): string | null {
  if (typeof value !== 'string' || !value.trim()) return 'Write the message clubs send.';
  if (value.length > MESSAGE_TEMPLATE_MAX) return `The message can be at most ${MESSAGE_TEMPLATE_MAX} characters.`;
  if (/[\u0000-\u0008\u000b-\u001f\u007f]/.test(value)) return 'The message contains characters that cannot be sent.';
  if (/[{}]/.test(value.replace(/\{(amount|club|code)\}/g, ''))) return 'Only {amount}, {club} and {code} can go inside braces.';
  return null;
}

const invalid = (message: string) => new ProError(400, 'INVALID_PAYMENT_SETTINGS', message);
const record = (value: unknown, what: string): Record<string, unknown> => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw invalid(`${what} is missing.`);
  return value as Record<string, unknown>;
};
const text = (value: unknown, what: string, min: number, max: number, required: boolean) => {
  const raw = value === undefined || value === null ? '' : value;
  if (typeof raw !== 'string') throw invalid(`${what} must be text.`);
  const trimmed = raw.replace(/\s+/g, ' ').trim();
  if (/[\u0000-\u001f\u007f]/.test(trimmed)) throw invalid(`${what} contains characters that are not allowed.`);
  if (!trimmed && !required) return '';
  if (trimmed.length < min || trimmed.length > max) throw invalid(`${what} must be ${min} to ${max} characters.`);
  return trimmed;
};

/**
 * Checks and cleans the payment details an administrator typed. An enabled method must be complete and well formed;
 * a switched-off method keeps whatever was typed, but anything typed must still be well formed.
 */
export function validatePaymentSettings(input: unknown): PaymentSettings {
  const root = record(input, 'Payment details');
  const wallet = (raw: unknown, what: string): WalletSetting => {
    const o = record(raw, what);
    const enabled = o.enabled === true;
    const rawNumber = typeof o.number === 'string' ? o.number.trim() : '';
    const title = text(o.title, `${what} account title`, 2, 60, enabled);
    let number = '';
    if (enabled || rawNumber) {
      const normal = normalizePkMobile(rawNumber);
      if (!normal) throw invalid(`${what} number must be a Pakistani mobile number like 03XXXXXXXXX.`);
      number = normal;
    }
    return { enabled, number, title };
  };
  const bankRow = (raw: unknown): BankSetting => {
    const o = record(raw, 'Bank transfer');
    const enabled = o.enabled === true;
    const bank = text(o.bank, 'Bank name', 2, 60, enabled);
    const title = text(o.title, 'Bank account title', 2, 60, enabled);
    const rawIban = typeof o.iban === 'string' ? o.iban.trim() : '';
    let iban = '';
    if (enabled || rawIban) {
      const normal = normalizeIban(rawIban);
      if (!normal) throw invalid('The bank account number must start with PK and be 24 characters.');
      iban = normal;
    }
    return { enabled, bank, title, iban };
  };
  const easypaisa = wallet(root.easypaisa, 'Easypaisa');
  const jazzcash = wallet(root.jazzcash, 'JazzCash');
  const bank = bankRow(root.bank);
  const rawWhatsapp = typeof root.whatsappNumber === 'string' ? root.whatsappNumber.trim() : '';
  const anyEnabled = easypaisa.enabled || jazzcash.enabled || bank.enabled;
  let whatsappNumber = '';
  if (anyEnabled || rawWhatsapp) {
    const normal = normalizePkMobile(rawWhatsapp);
    if (!normal) throw invalid('The WhatsApp number must be a Pakistani mobile number like 03XXXXXXXXX.');
    whatsappNumber = normal;
  }
  const problem = templateProblem(root.messageTemplate);
  if (problem) throw invalid(problem);
  return { whatsappNumber, messageTemplate: root.messageTemplate as string, easypaisa, jazzcash, bank };
}

export const last4 = (value: string) => value.replace(/\s+/g, '').slice(-4);
export interface PaymentChange { method: PaymentMethodKey | 'messages'; change: string }
/**
 * What to write to the audit log when payment details change. Only the LAST 4 digits of a number are ever
 * included, never the whole number, so the log cannot be used to read the payment numbers.
 */
export function paymentChanges(before: PaymentSettings, after: PaymentSettings): PaymentChange[] {
  const out: PaymentChange[] = [];
  for (const key of ['easypaisa', 'jazzcash'] as const) {
    const a = before[key], b = after[key];
    if (a.enabled !== b.enabled) out.push({ method: key, change: b.enabled ? 'switched on' : 'switched off' });
    if (a.number !== b.number) out.push({ method: key, change: b.number ? `number changed, now ends ${last4(b.number)}` : 'number cleared' });
    if (a.title !== b.title) out.push({ method: key, change: 'account title changed' });
  }
  const a = before.bank, b = after.bank;
  if (a.enabled !== b.enabled) out.push({ method: 'bank', change: b.enabled ? 'switched on' : 'switched off' });
  if (a.iban !== b.iban) out.push({ method: 'bank', change: b.iban ? `account number changed, now ends ${last4(b.iban)}` : 'account number cleared' });
  if (a.bank !== b.bank) out.push({ method: 'bank', change: 'bank name changed' });
  if (a.title !== b.title) out.push({ method: 'bank', change: 'account title changed' });
  if (before.whatsappNumber !== after.whatsappNumber) out.push({ method: 'messages', change: after.whatsappNumber ? `WhatsApp number changed, now ends ${last4(after.whatsappNumber)}` : 'WhatsApp number cleared' });
  if (before.messageTemplate !== after.messageTemplate) out.push({ method: 'messages', change: 'message changed' });
  return out;
}

// ---- what the app receives ----------------------------------------------------------------------------------

export type PaymentMethodDto =
  | { key: 'easypaisa' | 'jazzcash'; number: string; title: string }
  | { key: 'bank'; bank: string; title: string; iban: string };
export interface PaymentInfoDto {
  /** The platform switch. When off, nothing else is returned and the app hides "How to pay". */
  manualPayments: boolean;
  methods: PaymentMethodDto[];
  amountRs: number; dueDate: string | null; code: string | null;
  /** A running discount, for example "50% off, 2 payments left". Absent when there is none. */
  discount?: string | null;
  whatsappNumber: string | null; messageTemplate: string | null;
}
const NOTHING: PaymentInfoDto = { manualPayments: false, methods: [], amountRs: 0, dueDate: null, code: null, whatsappNumber: null, messageTemplate: null };

export interface PaymentSettingsStore {
  /** The platform switch (PlatformSwitch.manualPayments) and the saved payment details. */
  load(): Promise<{ manualPayments: boolean; settings: PaymentSettings }>;
  codeFor(ownerId: string): Promise<string | null>;
  /**
   * Gives this owner `code` unless another owner already holds it. Resolves to the code the owner ends up with
   * (one they already had always wins, so a code never changes) or null when `code` belongs to someone else.
   */
  claimCode(ownerId: string, code: string): Promise<string | null>;
}
export interface PaymentDeps extends ProDeps { settings: PaymentSettingsStore; random?: () => number }

export class InMemoryPaymentStore implements PaymentSettingsStore {
  codes = new Map<string, string>();
  constructor(public manualPayments = false, public settings: PaymentSettings = emptyPaymentSettings()) {}
  async load() { return { manualPayments: this.manualPayments, settings: JSON.parse(JSON.stringify(this.settings)) as PaymentSettings }; }
  async codeFor(ownerId: string) { return this.codes.get(ownerId) ?? null; }
  async claimCode(ownerId: string, code: string) {
    const mine = this.codes.get(ownerId);
    if (mine) return mine;
    if ([...this.codes.values()].includes(code)) return null;
    this.codes.set(ownerId, code);
    return code;
  }
}

/** The methods an administrator has switched on AND filled in correctly. A half-filled method is never shown. */
export function usableMethods(settings: PaymentSettings): PaymentMethodDto[] {
  const out: PaymentMethodDto[] = [];
  for (const key of ['easypaisa', 'jazzcash'] as const) {
    const row = settings[key];
    if (row.enabled && normalizePkMobile(row.number) && row.title) out.push({ key, number: normalizePkMobile(row.number)!, title: row.title });
  }
  const bank = settings.bank;
  if (bank.enabled && bank.bank && bank.title && normalizeIban(bank.iban)) out.push({ key: 'bank', bank: bank.bank, title: bank.title, iban: normalizeIban(bank.iban)! });
  return out;
}

/**
 * "CC-" and four digits, 1000 to 9999. If a run of random picks all collide the length grows to five digits
 * (then six), so the supply never runs out. One code per owner, created once, never changed.
 */
export async function ensurePaymentCode(store: PaymentSettingsStore, ownerId: string, random: () => number = Math.random): Promise<string> {
  const existing = await store.codeFor(ownerId);
  if (existing) return existing;
  for (const digits of [4, 5, 6]) {
    const low = 10 ** (digits - 1), span = 9 * low;
    for (let attempt = 0; attempt < 25; attempt++) {
      const granted = await store.claimCode(ownerId, 'CC-' + String(low + Math.floor(random() * span)));
      if (granted) return granted;
    }
  }
  throw new ProError(503, 'CODE_UNAVAILABLE', 'Payment details are not available right now. Try again later.');
}

/**
 * What "How to pay" needs. Only for an owner whose plan is billed manually, and only their own amount, date and
 * code. With the platform switch off, or no complete method switched on, the answer has no methods and the
 * app hides "How to pay".
 */
export async function getPaymentInfo(deps: PaymentDeps, ownerId: string): Promise<PaymentInfoDto> {
  const id = validOwner(ownerId);
  const sub = await deps.store.subscription(id);
  if (!sub || sub.provider !== 'manual') throw new ProError(409, 'NOT_MANUAL', 'Your plan is not paid by manual payment.');
  const { manualPayments, settings } = await deps.settings.load();
  if (!manualPayments) return { ...NOTHING };
  const methods = usableMethods(settings);
  const whatsappNumber = normalizePkMobile(settings.whatsappNumber);
  const base = { manualPayments: true, methods, amountRs: amountDue(sub), dueDate: sub.currentPeriodEnd, discount: discountNote(sub), whatsappNumber, messageTemplate: templateProblem(settings.messageTemplate) ? DEFAULT_MESSAGE_TEMPLATE : settings.messageTemplate };
  if (!methods.length) return { ...base, code: null };
  return { ...base, code: await ensurePaymentCode(deps.settings, id, deps.random) };
}

/** This owner's own payment records, newest first. */
export async function listOwnerPayments(deps: ProDeps, ownerId: string): Promise<PaymentDto[]> {
  return deps.store.payments(validOwner(ownerId));
}
