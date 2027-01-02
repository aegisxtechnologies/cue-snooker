import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// The supported way for the owner console to create, change and delete sign-in accounts: the Supabase Auth admin API.
// It needs SUPABASE_SERVICE_ROLE_KEY (server only, never NEXT_PUBLIC_). Without it the admin routes fall back to writing the
// auth tables directly, which works today but can break silently when Supabase changes those tables.
let client: SupabaseClient | null | undefined;
let warned = false;

export function supabaseAdmin(): SupabaseClient | null {
  if (client !== undefined) return client;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  client = url && key ? createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
  if (!client && !warned) {
    warned = true;
    console.warn('[Supabase admin] SUPABASE_SERVICE_ROLE_KEY is not set; admin account changes write the auth tables directly.');
  }
  return client;
}

/** The message for an admin API refusal the administrator can act on, or null for a server fault. */
export function adminAuthProblem(error: { code?: string; status?: number } | null): string | null {
  if (!error) return null;
  if (error.code === 'email_exists' || error.code === 'user_already_exists') return 'This email is already registered.';
  if (error.code === 'weak_password') return 'Choose a stronger password that is not a common one.';
  if (error.code === 'email_address_invalid' || error.code === 'validation_failed') return 'Enter a valid email address.';
  return null;
}
