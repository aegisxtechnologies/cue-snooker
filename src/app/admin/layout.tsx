import { redirect } from 'next/navigation';
import { checkSuperAdmin } from '@/lib/adminAuth';
import { createSupabaseServerClient } from '@/lib/supabase-server';
import AdminShell from '@/components/admin/AdminShell';
import '../(owner)/overview/owner.css';
import './console.css';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'CueCloud · Owner console' };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  // The middleware already guards /admin; checking again here means a mis-set matcher cannot expose a page.
  if (!(await checkSuperAdmin())) redirect('/login');
  const { data: { user } } = await (await createSupabaseServerClient()).auth.getUser();
  return <AdminShell email={user?.email ?? ''}>{children}</AdminShell>;
}
