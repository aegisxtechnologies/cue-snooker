import { cache } from 'react';
import { createSupabaseServerClient } from './supabase-server';

/**
 * Returns the verified super-admin address, or null when it is not configured.
 * There is deliberately no fallback address: an unset value denies access.
 */
export function superAdminEmail(): string | null {
  const email = process.env.SUPER_ADMIN_EMAIL?.trim().toLowerCase();
  return email || null;
}

/**
 * The signed-in user, verified with Supabase Auth (getUser validates the token; getSession only reads the cookie).
 * Cached per request, so a layout and its page share one Auth call instead of making several.
 */
export const getVerifiedUser = cache(async () => {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  return error ? null : user;
});

export async function checkSuperAdmin(): Promise<boolean> {
  const expected = superAdminEmail();
  if (!expected) return false;

  const user = await getVerifiedUser();
  if (!user?.email) return false;

  return user.email.toLowerCase() === expected && !!user.email_confirmed_at;
}
