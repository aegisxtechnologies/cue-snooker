import { emptyState, type State } from '../core/club-sync';

/** Copies the website club's active tables into a fresh device-sync state, owned by `deviceId`. */
export function seedState(tables: { id: string; name: string; rates: unknown }[], deviceId: string): State {
  const state = emptyState();
  state.tables = tables.map(t => ({
    id: t.id,
    name: t.name,
    rates: Object.fromEntries(Object.entries((t.rates ?? {}) as Record<string, unknown>).filter(([, v]) => Number.isInteger(v) && (v as number) >= 0)) as Record<string, number>,
    ownerDeviceId: deviceId,
  }));
  return state;
}
