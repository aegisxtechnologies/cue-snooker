import type { LedgerEntry } from './accounting';

/**
 * A bill's ledger keeps the TOTAL discount on each discount entry (a second Rs 20 discount after Rs 50 is stored as 70). To show each row
 * as what it changed, this gives every discount entry the amount it added (or took back, as a negative number), in ledger order.
 */
export function discountSteps(entries: readonly LedgerEntry[]): Map<string, number> {
  const steps = new Map<string, number>();
  const totals = new Map<string, number>();
  for (const entry of entries) {
    if (entry.action !== 'discount') continue;
    const before = totals.get(entry.logId) ?? 0, total = entry.amount ?? 0;
    steps.set(entry.id, total - before);
    totals.set(entry.logId, total);
  }
  return steps;
}
