import { redirect } from 'next/navigation';
import { checkSuperAdmin, getVerifiedUser } from '@/lib/adminAuth';
import AdminShell from '@/components/admin/AdminShell';
import '../(owner)/overview/owner.css';
import './console.css';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'CueCloud · Owner console' };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  // The middleware already guards /admin; checking again here means a mis-set matcher cannot expose a page.
  if (!(await checkSuperAdmin())) redirect('/login');
  const user = await getVerifiedUser();
  return <AdminShell email={user?.email ?? ''}>{children}</AdminShell>;
}
