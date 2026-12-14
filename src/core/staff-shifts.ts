import { bill, movements } from './accounting';
import type { State } from './club-sync';

export interface TeamMember {
  id: string;
  name: string;
  username: string;
  phone: string;
  role: 'owner' | 'manager' | 'staff';
  disabled: boolean;
  hasPin: boolean;
  clubs?: string[];
}
export interface ShiftDto {
  id: string;
  staffId: string;
  staffName: string;
  deviceId: string;
  startedAt: string;
  endedAt: string | null;
  cashHandedOver: number | null;
}
export type ShiftTotals = ReturnType<typeof shiftTotals>;

/** Attribute money movements to the stable staff ID and device, even after a rename or removal. */
export function shiftTotals(state: Pick<State, 'logs' | 'ledger' | 'sessionHistory'>, shift: Pick<ShiftDto, 'staffId' | 'deviceId' | 'startedAt' | 'endedAt'>, now = Date.now()) {
  const start = Date.parse(shift.startedAt);
  const end = shift.endedAt ? Date.parse(shift.endedAt) : now + 1;
  const inShift = (at: string) => Date.parse(at) >= start && Date.parse(at) < end;
  const onDevice = new Set((state.sessionHistory ?? []).filter(session => session.closedBy === shift.deviceId).map(session => session.id));
  const ownedLogs = state.logs.filter(log => log.loggedBy?.id === shift.staffId && onDevice.has(log.sessionId) && inShift(log.timestamp));
  const logIds = new Set(ownedLogs.map(log => log.id));
  const ledger = (state.ledger ?? []).filter(entry => Date.parse(entry.timestamp) < end);
  const movementIds = new Set(ledger.filter(entry => entry.actor?.id === shift.staffId && entry.deviceId === shift.deviceId && inShift(entry.timestamp)).map(entry => entry.id));
  const byTable = new Map<string, { name: string; games: number; sales: number }>();
  let sales = 0, collected = 0, refunded = 0, discounts = 0, games = 0;
  for (const row of movements({ logs: state.logs, ledger })) {
    if (row.kind === 'charge' ? !logIds.has(row.logId) : !movementIds.has(row.id)) continue;
    sales += row.sales;
    games += row.games;
    collected += row.collected;
    refunded += row.refunded;
    if (row.kind === 'discount') discounts -= row.sales;
    const table = byTable.get(row.tableId) ?? { name: row.tableName, games: 0, sales: 0 };
    table.games += row.games;
    table.sales += row.sales;
    byTable.set(row.tableId, table);
  }
  const due = ownedLogs.reduce((total, log) => total + bill(log, ledger).due, 0);
  return { sales, games, collected, refunded, cash: collected - refunded, discounts, due, byTable: [...byTable.values()] };
}
