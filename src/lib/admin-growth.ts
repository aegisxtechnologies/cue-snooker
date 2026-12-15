import { adminClubContext } from '../core/admin-clubs';
import { boardColumns, buildFunnel, IMPORT_MAX_CHARS, parseLeadsCsv, STAGE_LABEL, validateLead, validateStageMove, type Stage } from '../core/admin-growth';
import { ProError } from '../core/entitlements';
import { loadClubRecords } from './admin-clubs';
import { loadSubscriptionData } from './admin-plans';
import { prisma } from './prisma';

/** The sign-up funnel and the leads board. Super admin only. */
export async function adminGrowth(now = Date.now()) {
  const [records, subscriptions, leads] = await Promise.all([loadClubRecords(), loadSubscriptionData(), prisma.consoleLead.findMany({ orderBy: { updatedAt: 'desc' }, take: 2000 })]);
  const context = adminClubContext(subscriptions.records, subscriptions.plans, now);
  return {
    funnel: buildFunnel(records, context.entitlements, now),
    board: boardColumns(leads.map(lead => ({ id: lead.id, name: lead.name, city: lead.city, area: lead.area, rep: lead.rep, note: lead.note, stage: lead.stage as Stage, updatedAt: lead.updatedAt.toISOString() }))),
    lost: leads.filter(lead => lead.stage === 'lost').length,
  };
}

export async function addLead(body: unknown, adminEmail: string) {
  const lead = validateLead(body);
  const message = `Added lead ${lead.name}${lead.city ? ' (' + lead.city + ')' : ''}`;
  const row = await prisma.$transaction(async tx => {
    const created = await tx.consoleLead.create({ data: { ...lead, createdBy: adminEmail } });
    await tx.auditLog.create({ data: { actorEmail: adminEmail, action: 'UPDATE_LEAD', details: message } });
    return created;
  });
  return { id: row.id, message };
}

export async function moveLead(body: unknown, adminEmail: string) {
  const { id, stage } = validateStageMove(body);
  return prisma.$transaction(async tx => {
    const lead = await tx.consoleLead.findUnique({ where: { id } });
    if (!lead) throw new ProError(404, 'LEAD_NOT_FOUND', 'That lead was not found.');
    if (lead.stage === stage) return { message: `${lead.name} is already ${STAGE_LABEL[stage].toLowerCase()}` };
    const message = `Moved lead ${lead.name} to ${STAGE_LABEL[stage].toLowerCase()}`;
    await tx.consoleLead.update({ where: { id }, data: { stage, updatedAt: new Date() } });
    await tx.auditLog.create({ data: { actorEmail: adminEmail, action: 'UPDATE_LEAD', details: message } });
    return { message };
  });
}

/** Imports leads from CSV text. Rows that cannot be used are returned by row number; the rest are saved together. */
export async function importLeads(body: unknown, adminEmail: string) {
  const csv = (body as { csv?: unknown } | null)?.csv;
  if (typeof csv !== 'string' || !csv.trim()) throw new ProError(400, 'EMPTY_IMPORT', 'Choose a CSV file.');
  if (csv.length > IMPORT_MAX_CHARS) throw new ProError(413, 'TOO_LARGE', 'That file is too large. Import up to 500 clubs at a time.');
  return prisma.$transaction(async tx => {
    const existing = await tx.consoleLead.findMany({ select: { name: true, city: true } });
    const { leads, skipped } = parseLeadsCsv(csv, existing);
    if (leads.length) {
      await tx.consoleLead.createMany({ data: leads.map(lead => ({ ...lead, createdBy: adminEmail })) });
      await tx.auditLog.create({ data: { actorEmail: adminEmail, action: 'UPDATE_LEAD', details: `Imported ${leads.length} lead${leads.length === 1 ? '' : 's'}${skipped.length ? ` (${skipped.length} skipped)` : ''}` } });
    }
    return { imported: leads.length, skipped: skipped.slice(0, 20), skippedTotal: skipped.length };
  });
}
