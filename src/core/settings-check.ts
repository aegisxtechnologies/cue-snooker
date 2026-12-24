import { gameTypes } from './club-sync';

export const MAX_RATE = 1_000_000;
export const MIN_DURATION_SECONDS = 60;
export const MAX_DURATION_SECONDS = 86_400;

/**
 * What is wrong with the table names, rates and timer lengths on the Settings screen, in words for the owner, or null when
 * they can be saved. The server checks the same limits; this just says so before anything is sent.
 */
export function settingsProblem(
  tables: readonly { name: string; rates: Record<string, number> }[],
  durations: Record<string, number>,
): string | null {
  for (const table of tables) {
    const name = table.name.trim();
    if (name.length < 1 || name.length > 60) return 'Every table needs a name of 1 to 60 characters.';
    for (const game of gameTypes) {
      const rate = table.rates[game];
      if (!Number.isInteger(rate) || rate < 0 || rate > MAX_RATE) return `${name || 'A table'}: the ${game} rate must be a whole number of rupees from 0 to ${MAX_RATE.toLocaleString('en-PK')}.`;
    }
  }
  for (const game of gameTypes) {
    const seconds = durations[game];
    if (!Number.isFinite(seconds) || seconds < MIN_DURATION_SECONDS || seconds > MAX_DURATION_SECONDS) return `The ${game} time must be between 1 minute and 24 hours.`;
  }
  return null;
}
