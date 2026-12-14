import { ManualProvider, NotConfiguredProvider, StubProvider, type BillingProvider } from '../core/billing';

/**
 * Chooses the billing provider from the server environment (BILLING_PROVIDER).
 * - development: defaults to the stub (a free trial, no payment).
 * - production: there is NO default. The stub is never used, so an unconfigured server refuses to sell Pro.
 * Google Play is not implemented yet and refuses cleanly.
 */
export function chooseProvider(env: { BILLING_PROVIDER?: string; NODE_ENV?: string }): BillingProvider {
  const wanted = env.BILLING_PROVIDER?.trim().toLowerCase();
  const production = env.NODE_ENV === 'production';
  if (wanted === 'manual') return new ManualProvider();
  if (wanted === 'google_play') return new NotConfiguredProvider('google_play');
  if (wanted === 'stub' || (!wanted && !production)) return production ? new NotConfiguredProvider('stub') : new StubProvider();
  return new NotConfiguredProvider('google_play');
}

export const activeProvider = () => chooseProvider({ BILLING_PROVIDER: process.env.BILLING_PROVIDER, NODE_ENV: process.env.NODE_ENV });
