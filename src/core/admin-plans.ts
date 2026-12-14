// Pure rules for the owner console's Plans and pricing page (A6). No I/O.
import { DEFAULT_PLANS, entitlementFor, ProError, PRO_FEATURES, PRO_PLAN_KEYS, type PlanConfig, type ProFeature, type SubscriptionRecord } from './entitlements';

export type EditablePlanKey = typeof PRO_PLAN_KEYS[number];
export interface PlanEdit { key: EditablePlanKey; priceRs: number; maxClubs: number; maxDevices: number; maxStaff: number; trialDays: number; active: boolean }

/** Bounds for each number the console can set. The Free plan is fixed in code (FREE_LIMITS), so it is not editable. */
export const PLAN_LIMITS = {
  priceRs: { min: 0, max: 1_000_000, label: 'Price' }, maxClubs: { min: 1, max: 50, label: 'Clubs' },
  maxDevices: { min: 1, max: 200, label: 'Devices' }, maxStaff: { min: 0, max: 500, label: 'Staff' }, trialDays: { min: 0, max: 90, label: 'Trial days' },
} as const;
const NUMBER_FIELDS = ['priceRs', 'maxClubs', 'maxDevices', 'maxStaff', 'trialDays'] as const;

/** What the Pro plans include, in the order the page lists them. Derived from the code that gates each feature, so it cannot drift. */
export const FEATURE_LABELS: Record<ProFeature, string> = {
  multi_club: 'Several clubs', sync: 'Sync across phones', staff: 'Staff accounts and roles',
  backup: 'Cloud backup', summary: 'Daily WhatsApp summary', web: 'Web dashboard',
};
export const FEATURE_ROWS = PRO_FEATURES.map(feature => ({ feature, label: FEATURE_LABELS[feature] }));

const isPlainObject = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);

const PERIOD_ORDER = { none: 0, month: 1, year: 2 } as const;

/** The plans the page edits, Free then monthly then yearly: the stored rows, or the seed values when the table is still empty. */
export function planRows(stored: readonly PlanConfig[] | undefined): PlanConfig[] {
  const rows = stored?.length ? stored : DEFAULT_PLANS;
  return rows.map(plan => ({ ...plan })).sort((a, b) => PERIOD_ORDER[a.period] - PERIOD_ORDER[b.period]);
}

/**
 * Checks a save request: `{ plans: [{ key, priceRs, maxClubs, maxDevices, maxStaff, trialDays, active }] }`.
 * Returns only plans that actually change; throws ProError(400) for anything invalid so nothing is half saved.
 */
export function validatePlanEdits(body: unknown, current: readonly PlanConfig[]): PlanEdit[] {
  if (!isPlainObject(body) || !Array.isArray(body.plans) || body.plans.length === 0 || body.plans.length > PRO_PLAN_KEYS.length) {
    throw new ProError(400, 'INVALID_REQUEST', 'Send the plans to save.');
  }
  const seen = new Set<string>();
  const edits: PlanEdit[] = [];
  for (const raw of body.plans) {
    if (!isPlainObject(raw)) throw new ProError(400, 'INVALID_REQUEST', 'Each plan must be an object.');
    const key = raw.key;
    if (typeof key !== 'string' || !(PRO_PLAN_KEYS as readonly string[]).includes(key)) throw new ProError(400, 'INVALID_PLAN', 'Only the Pro plans can be edited.');
    if (seen.has(key)) throw new ProError(400, 'INVALID_REQUEST', 'Each plan can appear once.');
    seen.add(key);
    const existing = current.find(plan => plan.key === key);
    if (!existing) throw new ProError(404, 'PLAN_NOT_FOUND', 'That plan does not exist.');
    const edit = { key: key as EditablePlanKey, active: raw.active } as PlanEdit;
    if (typeof raw.active !== 'boolean') throw new ProError(400, 'INVALID_ACTIVE', 'Choose whether the plan is on sale.');
    for (const field of NUMBER_FIELDS) {
      const value = raw[field], { min, max, label } = PLAN_LIMITS[field];
      if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
        throw new ProError(400, 'INVALID_' + field.toUpperCase(), `${label} must be a whole number from ${min.toLocaleString('en-US')} to ${max.toLocaleString('en-US')}.`);
      }
      edit[field] = value;
    }
    if (NUMBER_FIELDS.some(field => edit[field] !== existing[field]) || edit.active !== existing.active) edits.push(edit);
  }
  // Selling nothing would leave every club unable to start Pro, so at least one Pro plan stays on sale.
  const after = current.filter(plan => plan.key !== 'free').map(plan => edits.find(edit => edit.key === plan.key)?.active ?? plan.active);
  if (!after.some(Boolean)) throw new ProError(400, 'NO_ACTIVE_PLAN', 'Keep at least one Pro plan on sale.');
  return edits;
}

const rupees = (value: number) => 'Rs ' + value.toLocaleString('en-US');
const FIELD_TEXT: Record<typeof NUMBER_FIELDS[number], (value: number) => string> = {
  priceRs: rupees, maxClubs: String, maxDevices: String, maxStaff: String, trialDays: String,
};
const FIELD_NAME = { priceRs: 'price', maxClubs: 'clubs', maxDevices: 'devices', maxStaff: 'staff', trialDays: 'trial days' } as const;

/** One audit sentence per edited plan, for example `Pro monthly: price Rs 2,500 to Rs 3,000, trial days 14 to 7`. */
export function describePlanEdits(current: readonly PlanConfig[], edits: readonly PlanEdit[]): string {
  return edits.map(edit => {
    const before = current.find(plan => plan.key === edit.key)!;
    const parts = NUMBER_FIELDS.filter(field => edit[field] !== before[field])
      .map(field => `${FIELD_NAME[field]} ${FIELD_TEXT[field](before[field])} to ${FIELD_TEXT[field](edit[field])}`);
    if (edit.active !== before.active) parts.push(edit.active ? 'put on sale' : 'taken off sale');
    return `${before.name}: ${parts.join(', ')}`;
  }).join('; ');
}

export function applyPlanEdits(current: readonly PlanConfig[], edits: readonly PlanEdit[]): PlanConfig[] {
  return current.map(plan => {
    const edit = edits.find(item => item.key === plan.key);
    return edit ? { ...plan, priceRs: edit.priceRs, maxClubs: edit.maxClubs, maxDevices: edit.maxDevices, maxStaff: edit.maxStaff, trialDays: edit.trialDays, active: edit.active } : plan;
  });
}

/** How many owners currently hold Pro on each plan (a paused or expired owner is not counted). */
export function planSubscribers(records: readonly SubscriptionRecord[], plans: readonly PlanConfig[], now: number): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const record of records) {
    if (!entitlementFor(record, plans, now).pro) continue;
    counts[record.planKey] = (counts[record.planKey] ?? 0) + 1;
  }
  return counts;
}
