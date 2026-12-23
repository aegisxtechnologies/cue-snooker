// Pure rules behind the owner console Growth page (A11): the sign-up funnel and the leads pipeline. No I/O.
import type { AdminClubRecord } from './admin-clubs';
import { canonicalCity } from './admin-areas';
import { ProError, type Entitlement } from './entitlements';

const DAY = 86_400_000;
export const FUNNEL_DAYS = 30;

export interface FunnelStep { key: string; label: string; count: number; percent: number }

/**
 * From account to Pro for clubs created in the last 30 days. Every step is something the server can see:
 * an account (a club with an owner), a table, a bill, a bill logged a week or more after joining, and a paying plan.
 * App installs are not recorded anywhere, so the funnel starts at the account.
 */
export function buildFunnel(clubs: readonly AdminClubRecord[], entitlements: ReadonlyMap<string, Entitlement>, now: number): { steps: FunnelStep[]; days: number } {
  const since = now - FUNNEL_DAYS * DAY;
  const cohort = clubs.filter(club => Date.parse(club.joinedAt) >= since && club.ownerId);
  const tables = (club: AdminClubRecord) => (club.stats ? club.stats.tables : club.websiteTables);
  const started = cohort.filter(club => tables(club) > 0);
  const billed = started.filter(club => (club.stats?.bills ?? 0) > 0);
  // A bill a week or more after joining exists exactly when the latest bill is that late.
  const active = billed.filter(club => Date.parse(club.stats!.lastBillAt ?? '') - Date.parse(club.joinedAt) >= 7 * DAY);
  const paying = cohort.filter(club => { const e = entitlements.get(club.ownerId!); return !!e?.pro && !e.trial; });
  const counts: [string, string, number][] = [
    ['account', 'Created an account', cohort.length], ['table', 'Started a first table', started.length], ['bill', 'Logged a first bill', billed.length],
    ['day7', 'Still logging a week after joining', active.length], ['pro', 'Upgraded to Pro', paying.length],
  ];
  const top = counts[0][2];
  return { steps: counts.map(([key, label, count]) => ({ key, label, count, percent: top ? Math.round((count / top) * 100) : 0 })), days: FUNNEL_DAYS };
}

export const STAGES = ['visit_planned', 'demo_done', 'on_trial', 'won', 'lost'] as const;
export type Stage = typeof STAGES[number];
export const STAGE_LABEL: Record<Stage, string> = { visit_planned: 'Visit planned', demo_done: 'Demo done', on_trial: 'On trial', won: 'Won', lost: 'Lost' };
export const BOARD_STAGES = ['visit_planned', 'demo_done', 'on_trial', 'won'] as const satisfies readonly Stage[];

export interface LeadInput { name: string; city: string; area: string; rep: string; note: string; stage: Stage }
export interface Lead extends LeadInput { id: string }

const tidy = (value: unknown, max: number, what: string, required = false) => {
  const text = typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
  if (/[\u0000-\u001f<>]/.test(text)) throw new ProError(400, 'INVALID_LEAD', `${what} contains characters that are not allowed.`);
  if (text.length > max || (required && text.length < 2)) throw new ProError(400, 'INVALID_LEAD', required ? `${what} must be 2 to ${max} characters.` : `${what} can be at most ${max} characters.`);
  return text;
};
export const isStage = (value: unknown): value is Stage => (STAGES as readonly string[]).includes(value as string);

export function validateLead(body: unknown): LeadInput {
  const value = body as Record<string, unknown> | null;
  if (!value || typeof value !== 'object') throw new ProError(400, 'INVALID_LEAD', 'Send the lead details.');
  const stage = value.stage === undefined ? 'visit_planned' : value.stage;
  if (!isStage(stage)) throw new ProError(400, 'INVALID_STAGE', 'Choose a stage from the list.');
  return { name: tidy(value.name, 80, 'The club name', true), city: canonicalCity(tidy(value.city, 60, 'The city')), area: tidy(value.area, 60, 'The area'), rep: tidy(value.rep, 60, 'The rep'), note: tidy(value.note, 300, 'The note'), stage };
}

/** Checks `{ id, stage }` for moving a lead along the pipeline. */
export function validateStageMove(body: unknown): { id: string; stage: Stage } {
  const value = body as { id?: unknown; stage?: unknown } | null;
  if (!value || typeof value.id !== 'string' || !value.id || value.id.length > 100) throw new ProError(400, 'INVALID_ID', 'Choose a lead.');
  if (!isStage(value.stage)) throw new ProError(400, 'INVALID_STAGE', 'Choose a stage from the list.');
  return { id: value.id, stage: value.stage };
}

// ---- CSV import -------------------------------------------------------------------------------------------

export const IMPORT_MAX_ROWS = 500;
export const IMPORT_MAX_CHARS = 200_000;

/** Splits CSV text into rows of cells. Handles quotes, doubled quotes, commas and line breaks inside quotes. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = '', quoted = false;
  const body = text.replace(/^﻿/, '');
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (quoted) {
      if (ch === '"') { if (body[i + 1] === '"') { cell += '"'; i++; } else quoted = false; } else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && body[i + 1] === '\n') i++; row.push(cell); cell = ''; if (row.some(c => c.trim())) rows.push(row); row = []; }
    else cell += ch;
  }
  row.push(cell);
  if (row.some(c => c.trim())) rows.push(row);
  return rows;
}

const HEADERS: Record<string, keyof LeadInput> = { name: 'name', club: 'name', clubname: 'name', city: 'city', area: 'area', rep: 'rep', salesrep: 'rep', owner: 'rep', note: 'note', notes: 'note', stage: 'stage', status: 'stage' };
const STAGE_WORDS: Record<string, Stage> = { visitplanned: 'visit_planned', visit: 'visit_planned', demodone: 'demo_done', demo: 'demo_done', ontrial: 'on_trial', trial: 'on_trial', won: 'won', lost: 'lost' };

export interface ImportResult { leads: LeadInput[]; skipped: { row: number; reason: string }[] }
/**
 * Reads a CSV with a header row (name, city, area, rep, note, stage; other columns are ignored). Rows that cannot be used are
 * reported by row number rather than stopping the import. A club already in `existing` (same name and city) or repeated in the file is skipped.
 */
export function parseLeadsCsv(text: string, existing: readonly { name: string; city: string }[] = []): ImportResult {
  if (text.length > IMPORT_MAX_CHARS) throw new ProError(413, 'TOO_LARGE', 'That file is too large. Import up to 500 clubs at a time.');
  const rows = parseCsv(text);
  if (rows.length < 2) throw new ProError(400, 'EMPTY_IMPORT', 'The file needs a header row and at least one club.');
  const columns = rows[0].map(header => HEADERS[header.toLowerCase().replace(/[^a-z]/g, '')]);
  if (!columns.includes('name')) throw new ProError(400, 'NO_NAME_COLUMN', 'The first row must have a "name" column.');
  if (rows.length - 1 > IMPORT_MAX_ROWS) throw new ProError(413, 'TOO_MANY_ROWS', `Import up to ${IMPORT_MAX_ROWS} clubs at a time.`);
  const key = (name: string, city: string) => name.toLowerCase() + '|' + canonicalCity(city).toLowerCase();
  const seen = new Set(existing.map(lead => key(lead.name, lead.city)));
  const leads: LeadInput[] = [], skipped: ImportResult['skipped'] = [];
  rows.slice(1).forEach((cells, index) => {
    const row = index + 2, raw: Record<string, string> = {};
    columns.forEach((field, i) => { if (field) raw[field] = cells[i] ?? ''; });
    const stageWord = (raw.stage ?? '').toLowerCase().replace(/[^a-z]/g, '');
    if (stageWord && !STAGE_WORDS[stageWord]) { skipped.push({ row, reason: `Unknown stage "${raw.stage}"` }); return; }
    try {
      const lead = validateLead({ ...raw, stage: STAGE_WORDS[stageWord] ?? 'visit_planned' });
      if (seen.has(key(lead.name, lead.city))) { skipped.push({ row, reason: 'Already in the list' }); return; }
      seen.add(key(lead.name, lead.city));
      leads.push(lead);
    } catch (error) { skipped.push({ row, reason: error instanceof ProError ? error.message : 'Could not read this row' }); }
  });
  return { leads, skipped };
}

/** Leads grouped by stage for the board, newest first, with the number hidden when a column is long. */
export function boardColumns(leads: readonly (Lead & { updatedAt: string })[], show = 3) {
  return BOARD_STAGES.map(stage => {
    const all = leads.filter(lead => lead.stage === stage).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return { stage, label: STAGE_LABEL[stage], total: all.length, leads: all.slice(0, show), more: Math.max(0, all.length - show) };
  });
}
