import { auditSentence, describeSwitch, signupsBlock, switchStates, type SwitchKey } from '../core/admin-settings';
import { emptyPaymentSettings, paymentChanges, validatePaymentSettings, type PaymentSettings } from '../core/pro-payments';
import { prisma } from './prisma';
import { prismaPaymentStore } from './pro-payment-store';

const AUDIT_ROWS = 12;

/** Switch states and the latest audit rows for the Settings page. Super admin only. */
export async function adminSettings() {
  const [switches, audit] = await Promise.all([
    prisma.platformSwitch.findMany(),
    prisma.auditLog.findMany({ orderBy: { createdAt: 'desc' }, take: AUDIT_ROWS, select: { id: true, actorEmail: true, action: true, details: true, createdAt: true } }),
  ]);
  return {
    switches: switchStates(switches),
    audit: audit.map(row => ({ id: row.id, who: row.actorEmail.split('@')[0], what: auditSentence(row.action, row.details), at: row.createdAt.toISOString() })),
  };
}

export async function setSwitch(key: SwitchKey, enabled: boolean, adminEmail: string) {
  const text = describeSwitch(key, enabled);
  return prisma.$transaction(async tx => {
    const before = await tx.platformSwitch.findUnique({ where: { key } });
    const states = switchStates(before ? [before] : []);
    if (states[key] === enabled && before) return { changed: false, message: text };
    await tx.platformSwitch.upsert({ where: { key }, create: { key, enabled, updatedBy: adminEmail }, update: { enabled, updatedBy: adminEmail, updatedAt: new Date() } });
    await tx.auditLog.create({ data: { actorEmail: adminEmail, action: 'UPDATE_SWITCH', details: text } });
    return { changed: true, message: text };
  });
}

/** Whether new Pro sign-ups are open. Unset means open. */
export async function proSignupsOpen() {
  const row = await prisma.platformSwitch.findUnique({ where: { key: 'proSignups' } });
  return row ? row.enabled : true;
}

/** Throws 503 SIGNUPS_PAUSED when sign-ups are off and the owner is not already on Pro. */
export async function assertSignupsOpen(alreadyPro: boolean) {
  const problem = signupsBlock(await proSignupsOpen(), alreadyPro);
  if (problem) throw problem;
}

/** The saved payment details for the console form (the platform switch is set on Settings). Super admin only. */
export async function adminPaymentSettings(): Promise<PaymentSettings> {
  return (await prismaPaymentStore.load()).settings ?? emptyPaymentSettings();
}

/**
 * Saves the payment details. The audit row lists what changed and only the last 4 digits of any number, never a whole
 * number. Nothing is written when nothing changed.
 */
export async function savePaymentSettings(body: unknown, adminEmail: string) {
  const next = validatePaymentSettings(body);
  return prisma.$transaction(async tx => {
    const rows = await tx.paymentMethodSetting.findMany();
    const by = new Map(rows.map(row => [row.key, row]));
    const read = (key: string) => (by.get(key)?.data && typeof by.get(key)!.data === 'object' ? (by.get(key)!.data as Record<string, string>) : {});
    const before = emptyPaymentSettings();
    for (const key of ['easypaisa', 'jazzcash'] as const) before[key] = { enabled: !!by.get(key)?.enabled, number: read(key).number ?? '', title: read(key).title ?? '' };
    before.bank = { enabled: !!by.get('bank')?.enabled, bank: read('bank').bank ?? '', title: read('bank').title ?? '', iban: read('bank').iban ?? '' };
    if (read('messages').whatsappNumber) before.whatsappNumber = read('messages').whatsappNumber;
    if (read('messages').messageTemplate) before.messageTemplate = read('messages').messageTemplate;
    const changes = paymentChanges(before, next);
    if (!changes.length) return { changed: 0, message: null as string | null };
    const write = (key: string, enabled: boolean, data: Record<string, string>) =>
      tx.paymentMethodSetting.upsert({ where: { key }, create: { key, enabled, data, updatedBy: adminEmail }, update: { enabled, data, updatedBy: adminEmail, updatedAt: new Date() } });
    await write('easypaisa', next.easypaisa.enabled, { number: next.easypaisa.number, title: next.easypaisa.title });
    await write('jazzcash', next.jazzcash.enabled, { number: next.jazzcash.number, title: next.jazzcash.title });
    await write('bank', next.bank.enabled, { bank: next.bank.bank, title: next.bank.title, iban: next.bank.iban });
    await write('messages', false, { whatsappNumber: next.whatsappNumber, messageTemplate: next.messageTemplate });
    const label = { easypaisa: 'Easypaisa', jazzcash: 'JazzCash', bank: 'Bank transfer', messages: 'Messages' } as const;
    const message = changes.map(item => `${label[item.method]} ${item.change}`).join('; ');
    await tx.auditLog.create({ data: { actorEmail: adminEmail, action: 'UPDATE_PAYMENT_DETAILS', details: message } });
    return { changed: changes.length, message };
  }, { isolationLevel: 'Serializable' });
}
