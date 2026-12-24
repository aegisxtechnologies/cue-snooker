import { redirect } from 'next/navigation';
import Link from 'next/link';
import { ProError } from '@/core/entitlements';
import { ownerWebAccess } from '@/lib/owner-web';
import OwnerShell from '@/components/owner/OwnerShell';
import './owner.css';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'CueCloud Pro · Owner workspace' };

export default async function OwnerLayout({ children }: { children: React.ReactNode }) {
  try {
    const { email, entitlement } = await ownerWebAccess();
    return <OwnerShell email={email} plan={entitlement.planName}>{children}</OwnerShell>;
  } catch (error) {
    if (error instanceof ProError && error.status === 401) redirect('/login?next=/overview');
    const label = error instanceof ProError && error.status === 402 ? 'CueCloud Pro required' : 'Owner workspace';
    const message = error instanceof ProError ? error.message : 'The workspace is unavailable. Try again shortly.';
    const proRequired = error instanceof ProError && error.status === 402;
    return <main className="owner-unavailable"><div className="owner-card"><h1>{label}</h1><p>{message}</p>
      {proRequired && <p>Pro keeps your phones and this website on one club, and adds device and staff management. It isn&apos;t on sale yet. Message us from Help and support and we&apos;ll tell you when it opens.</p>}
      {proRequired && <Link href="/support" className="owner-button mr-2">Contact us</Link>}
      <Link href="/dashboard" className="owner-button">Back to club dashboard</Link>
    </div></main>;
  }
}
