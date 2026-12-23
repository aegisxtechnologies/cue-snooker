import Link from 'next/link';

export const metadata = { title: 'CueCloud · Page not found' };

/** Shown for any address that does not exist. Dark like the console, with a way back. */
export default function NotFound() {
  return <main style={{ minHeight: '100dvh', display: 'grid', placeItems: 'center', padding: 24, background: '#0a0a0a', color: '#f5f5f5', colorScheme: 'dark' }}>
    <div style={{ width: 'min(100%, 420px)', textAlign: 'center' }}>
      <p aria-hidden="true" style={{ margin: '0 auto 20px', width: 48, height: 48, borderRadius: '50%', border: '14px solid #38cf65', background: '#0a0a0a' }}/>
      <h1 style={{ fontSize: 26, fontWeight: 700, letterSpacing: '-.02em', margin: 0 }}>Page not found</h1>
      <p style={{ margin: '12px 0 24px', color: '#a6a6a6', lineHeight: 1.5 }}>There is nothing at this address. It may have moved, or the link may have a typo.</p>
      <Link href="/" style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', minHeight: 44, padding: '0 22px', borderRadius: 10, background: '#38cf65', color: '#0a170d', fontWeight: 650 }}>Go to CueCloud</Link>
    </div>
  </main>;
}
