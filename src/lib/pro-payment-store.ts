import { prisma } from './prisma';
import { emptyPaymentSettings, type PaymentSettings, type PaymentSettingsStore } from '../core/pro-payments';

const text = (value: unknown) => (typeof value === 'string' ? value : '');
const fields = (value: unknown): Record<string, unknown> => (value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {});

/**
 * Postgres-backed payment details (tables from prisma/pro.sql). Server only: the numbers are read here and sent to a
 * signed-in manual-billing owner by /api/pro/payment-info. Nothing in this file contains a payment number.
 */
export const prismaPaymentStore: PaymentSettingsStore = {
  async load() {
    const [flag, rows] = await Promise.all([prisma.platformSwitch.findUnique({ where: { key: 'manualPayments' } }), prisma.paymentMethodSetting.findMany()]);
    const by = new Map(rows.map(row => [row.key, row]));
    const settings: PaymentSettings = emptyPaymentSettings();
    for (const key of ['easypaisa', 'jazzcash'] as const) {
      const row = by.get(key), data = fields(row?.data);
      settings[key] = { enabled: !!row?.enabled, number: text(data.number), title: text(data.title) };
    }
    const bank = by.get('bank'), bankData = fields(bank?.data);
    settings.bank = { enabled: !!bank?.enabled, bank: text(bankData.bank), title: text(bankData.title), iban: text(bankData.iban) };
    const messages = fields(by.get('messages')?.data);
    if (text(messages.whatsappNumber)) settings.whatsappNumber = text(messages.whatsappNumber);
    if (text(messages.messageTemplate)) settings.messageTemplate = text(messages.messageTemplate);
    return { manualPayments: !!flag?.enabled, settings };
  },
  async codeFor(ownerId) {
    return (await prisma.proPaymentCode.findUnique({ where: { ownerSupabaseId: ownerId } }))?.code ?? null;
  },
  async claimCode(ownerId, code) {
    try {
      await prisma.proPaymentCode.create({ data: { ownerSupabaseId: ownerId, code } });
      return code;
    } catch {
      // Either this owner already has a code (a concurrent request won: keep it) or the code belongs to someone else.
      return (await prisma.proPaymentCode.findUnique({ where: { ownerSupabaseId: ownerId } }))?.code ?? null;
    }
  },
};
