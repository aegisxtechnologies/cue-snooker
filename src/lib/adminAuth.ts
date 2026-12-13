import { createSupabaseServerClient } from './supabase-server';

/**
 * Returns the verified super-admin address, or null when it is not configured.
 * There is deliberately no fallback address: an unset value denies access.
 */
export function superAdminEmail(): string | null {
  const email = process.env.SUPER_ADMIN_EMAIL?.trim().toLowerCase();
  return email || null;
}

export async function checkSuperAdmin(): Promise<boolean> {
  const expected = superAdminEmail();
  if (!expected) return false;

  const supabase = await createSupabaseServerClient();
  // getUser() validates the token with Supabase Auth; getSession() only reads the cookie.
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user?.email) return false;

  return user.email.toLowerCase() === expected && !!user.email_confirmed_at;
}
