import { createBrowserClient } from '@supabase/ssr';

/**
 * Supabase client for Client Components. Replaces the deprecated
 * createClientComponentClient from @supabase/auth-helpers-nextjs.
 * createBrowserClient returns a singleton, so calling this per render is cheap.
 */
export function createSupabaseBrowserClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  );
}
