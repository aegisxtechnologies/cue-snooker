import { createHmac } from 'node:crypto';
import type { DeviceSyncClub, Prisma } from '../generated/client';
import { clubDay, dayStart } from '../core/accounting';
import type { State } from '../core/club-sync';
import { ProError } from '../core/entitlements';
import { defaultSummary, dueClubDay, summaryPhone, validateSummary, type SummarySettings } from '../core/pro-cloud';
import { rangeLabel, reportShareText } from '../core/report-share';
import { shiftTotals } from '../core/staff-shifts';

export async function summarySettings(tx: Prisma.TransactionClient, clubId: string): Promise<SummarySettings> {
  const row = await tx.proSummarySetting.findUnique({ where: { clubId } });
  return row ? validateSummary({ ...(row.config as Record<string, unknown>), enabled: row.enabled, revision: row.revision }) : defaultSummary();
}

export async function saveSummary(tx: Prisma.TransactionClient, clubId: string, input: Record<string, unknown>) {
  const data = validateSummary(input);
  const current = await summarySettings(tx, clubId);
  if (current.revision !== data.revision) throw new ProError(409, 'SUMMARY_CHANGED', 'The summary settings changed. Reload them before saving.');
  const { enabled, recipients, revision, ...options } = data;
  const config: Prisma.InputJsonObject = { ...options, recipients: recipients.map(row => ({ ...row })) };
  const row = await tx.proSummarySetting.upsert({ where: { clubId }, create: { clubId, enabled, revision: 1, config },
    update: { enabled, revision: { increment: 1 }, config } });
  return { ...data, revision: row.revision };
}

export async function summaryText(tx: Prisma.TransactionClient, club: DeviceSyncClub, settings: SummarySettings, now: number) {
  const date = clubDay(now);
  const start = dayStart(date);
  const end = start + 86_400_000;
  const state = club.state as unknown as State;
  const message = reportShareText({ clubName: club.name, data: state, start, end, now, label: rangeLabel(date, date),
    sections: { sales: settings.sales, tables: settings.tables } });
  if (!settings.shifts) return message;
  const until = Math.min(end, now + 1);
  const shifts = await tx.deviceSyncShift.findMany({
    where: { clubId: club.id, startedAt: { lt: new Date(until) }, OR: [{ endedAt: null }, { endedAt: { gt: new Date(start) } }] },
    include: { staff: { select: { name: true } } },
    orderBy: { startedAt: 'asc' },
  });
  const totals = new Map<string, { name: string; cash: number }>();
  for (const row of shifts) {
    const view = shiftTotals(state, {
      staffId: row.staffId, deviceId: row.deviceId,
      startedAt: new Date(Math.max(start, row.startedAt.getTime())).toISOString(),
      endedAt: new Date(Math.min(until, row.endedAt?.getTime() ?? until)).toISOString(),
    }, now);
    const prior = totals.get(row.staffId) ?? { name: row.staff.name, cash: 0 };
    totals.set(row.staffId, { ...prior, cash: prior.cash + view.cash });
  }
  const lines = [...totals.values()].map(row => `• ${row.name}: PKR ${row.cash.toLocaleString('en-PK')}`);
  const block = '*Staff shifts*\n' + (lines.length ? lines.join('\n') : 'No shifts recorded.');
  // The "Sent from CueCloud" line stays last: the shifts go in just before it.
  const footer = message.lastIndexOf('\n\nSent from CueCloud');
  return footer < 0 ? message + '\n\n' + block : message.slice(0, footer) + '\n\n' + block + message.slice(footer);
}

// The development provider records test runs and never calls an external service.
const developmentProvider = {
  async deliver(_message: { to: string; text: string }) { return 'dev-not-sent' as const; },
};

export async function testSummary(tx: Prisma.TransactionClient, club: DeviceSyncClub, phone: string, now = Date.now()) {
  let to: string;
  try { to = summaryPhone(phone); }
  catch { throw new ProError(400, 'OWNER_PHONE_REQUIRED', 'Add a WhatsApp number to your owner account before running a test.'); }
  const text = await summaryText(tx, club, await summarySettings(tx, club.id), now);
  const status = await developmentProvider.deliver({ to, text });
  await tx.proSummaryDelivery.create({ data: { clubId: club.id, recipientKey: 'owner-test', status } });
  return { status };
}

export async function runClubSummary(tx: Prisma.TransactionClient, club: DeviceSyncClub, now: number) {
  const settings = await summarySettings(tx, club.id);
  const dayKey = settings.enabled ? dueClubDay(now, settings.sendAt) : null;
  if (!dayKey) return 0;
  const key = process.env.CRON_SECRET;
  if (!key || key.length < 32) throw new ProError(503, 'CRON_UNAVAILABLE', 'Summary jobs are unavailable on this server.');
  let recorded = 0;
  let text: string | undefined;
  for (const recipient of settings.recipients.filter(row => row.consent)) {
    const recipientKey = createHmac('sha256', key).update(club.id + ':' + recipient.phone).digest('hex');
    const known = await tx.proSummaryDelivery.findUnique({ where: { clubId_dayKey_recipientKey: { clubId: club.id, dayKey, recipientKey } }, select: { id: true } });
    if (known) continue;
    text ??= await summaryText(tx, club, settings, now);
    const status = await developmentProvider.deliver({ to: recipient.phone, text });
    await tx.proSummaryDelivery.create({ data: { clubId: club.id, dayKey, recipientKey, status } });
    recorded++;
  }
  return recorded;
}
