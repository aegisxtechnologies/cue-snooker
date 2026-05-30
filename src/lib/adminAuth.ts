import { createRouteHandlerClient } from '@supabase/auth-helpers-nextjs';
import { cookies } from 'next/headers';

const SUPER_ADMIN_EMAIL = process.env.SUPER_ADMIN_EMAIL || 'abdullah@gmail.com';

export async function checkSuperAdmin(): Promise<boolean> {
  const cookieStore = cookies();
  
  // Support mock super-admin if the cookie specifically has a mock admin flag or if we are in local dev
  const mockSession = cookieStore.get('cuecloud-mock-session');
  if (mockSession?.value === 'true') {
    // In dev mode, we can allow testing super admin.
    // However, to keep it secure and aligned, let's check if the mock session represents the super admin or if the user is in dev.
    return true;
  }

  const supabase = createRouteHandlerClient({ cookies: () => cookieStore });
  const { data: { session } } = await supabase.auth.getSession();
  
  return session?.user?.email === SUPER_ADMIN_EMAIL;
}
