import { bill, type LedgerEntry } from './accounting';
import type { Log } from './club-sync';
import { customerKey, type Customer } from './customer';

// The dues list: everyone who still owes money, worked out from the club's own bills (a bill logged as "Pay later" or part paid, with
// the customer's name on it). Nothing is stored for it separately, so collecting a payment on a bill takes it off the list at once.

export interface DueBill { logId: string; due: number; billed: number; timestamp: string; tableName: string; gameType: string }
export interface DuePerson { key: string; name: string; phone?: string; due: number; bills: DueBill[]; since: string }
export interface DuesList { people: DuePerson[]; unnamed: { due: number; bills: DueBill[] }; total: number }

/** Who owes what, biggest first. Bills with money owed but no name are kept apart so they can be given one. */
export function duesList(books: { logs: readonly Log[]; ledger?: readonly LedgerEntry[] }): DuesList {
  const people = new Map<string, DuePerson>();
  const unnamed: DuesList['unnamed'] = { due: 0, bills: [] };
  // Logs are newest first, so the first name met for a person is the latest one they were written down as.
  for (const log of books.logs) {
    const b = bill(log, books.ledger as LedgerEntry[] | undefined);
    if (b.due <= 0) continue;
    const row: DueBill = { logId: log.id, due: b.due, billed: b.sales, timestamp: log.timestamp, tableName: log.tableName, gameType: log.gameType };
    if (!log.customer) { unnamed.due += b.due; unnamed.bills.push(row); continue; }
    const key = customerKey(log.customer);
    const person = people.get(key) ?? { key, name: log.customer.name, ...(log.customer.phone ? { phone: log.customer.phone } : {}), due: 0, bills: [], since: log.timestamp };
    if (!person.phone && log.customer.phone) person.phone = log.customer.phone;
    person.due += b.due; person.bills.push(row);
    if (log.timestamp < person.since) person.since = log.timestamp;
    people.set(key, person);
  }
  const list = [...people.values()].sort((a, b) => b.due - a.due || a.name.localeCompare(b.name));
  for (const person of list) person.bills.sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  unnamed.bills.sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  return { people: list, unnamed, total: list.reduce((n, p) => n + p.due, 0) + unnamed.due };
}

/** Everyone ever written on a bill, latest spelling first, for suggestions while typing a name. */
export function knownCustomers(logs: readonly Log[], limit = 200): Customer[] {
  const seen = new Map<string, Customer>();
  for (const log of logs) {
    if (!log.customer) continue;
    const key = customerKey(log.customer);
    if (!seen.has(key)) seen.set(key, log.customer);
    if (seen.size >= limit) break;
  }
  return [...seen.values()];
}

/** A short reminder the owner can send on WhatsApp. Plain words, the amount and the club's name, nothing else. */
export function reminderText(person: { name: string; due: number }, clubName: string) {
  const amount = 'Rs ' + Math.round(person.due).toLocaleString('en-PK');
  return `Hi ${person.name}, this is ${clubName.trim() || 'your snooker club'}. A reminder that ${amount} is still to be paid. Thank you.`;
}
