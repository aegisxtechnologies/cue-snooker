import { createServerClient } from '@supabase/ssr';
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { isCrossSiteWrite } from '@/core/same-site';
import { newNonce, pageContentSecurityPolicy } from '@/core/csp';

// No fallback address: when SUPER_ADMIN_EMAIL is unset, nobody is a super admin.
const SUPER_ADMIN_EMAIL = process.env.SUPER_ADMIN_EMAIL?.trim().toLowerCase() || null;

export async function middleware(req: NextRequest) {
  // API routes: only the cross-site check runs here (each route does its own sign-in). The sign-in cookie is attached by the
  // browser by itself, so a write that another site triggers is refused before it reaches any route.
  if (req.nextUrl.pathname.startsWith('/api/')) {
    const crossSite = isCrossSiteWrite({
      method: req.method,
      origin: req.headers.get('origin'),
      fetchSite: req.headers.get('sec-fetch-site'),
      // The Host header is what the browser typed; nextUrl.host can be rewritten (127.0.0.1 becomes localhost), which made same-site writes look cross-site.
      host: req.headers.get('x-forwarded-host') ?? req.headers.get('host') ?? req.nextUrl.host,
      hasAuthorization: !!req.headers.get('authorization'),
    });
    return crossSite
      ? NextResponse.json({ error: 'Requests must come from this site.', code: 'CROSS_SITE' }, { status: 403, headers: { 'Cache-Control': 'no-store' } })
      : NextResponse.next();
  }

  // Pages: a fresh script nonce every time. Next.js reads it from the request's policy header and adds it to its own scripts.
  const csp = pageContentSecurityPolicy({ nonce: newNonce(), supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL, dev: process.env.NODE_ENV !== 'production' });
  const forward = () => {
    const headers = new Headers(req.headers);
    headers.set('content-security-policy', csp);
    const next = NextResponse.next({ request: { headers } });
    next.headers.set('Content-Security-Policy', csp);
    return next;
  };
  let res = forward();

  // @supabase/ssr pattern: refreshed auth cookies are written to both the request
  // (so this request sees them) and the response (so the browser keeps them).
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return req.cookies.getAll();
        },
        setAll(cookiesToSet) {
          for (const { name, value } of cookiesToSet) req.cookies.set(name, value);
          res = forward();
          for (const { name, value, options } of cookiesToSet) res.cookies.set(name, value, options);
        },
      },
    }
  );

  // getUser() verifies the token with Supabase Auth and refreshes the cookie if needed.
  // Nothing may run between client creation and this call, or sessions can drop.
  const { data: { user } } = await supabase.auth.getUser();
  const isSuperAdmin = !!user?.email && !!SUPER_ADMIN_EMAIL
    && user.email.toLowerCase() === SUPER_ADMIN_EMAIL && !!user.email_confirmed_at;

  const pathname = req.nextUrl.pathname;

  // Redirects must carry any refreshed cookies, or the browser loses the session.
  const redirect = (to: string) => {
    const target = NextResponse.redirect(new URL(to, req.url));
    for (const cookie of res.cookies.getAll()) target.cookies.set(cookie);
    return target;
  };

  // --- Admin route protection ---
  if (pathname.startsWith('/admin')) {
    return isSuperAdmin ? res : redirect('/login');
  }

  // --- Suspended page (public) ---
  if (pathname === '/suspended') {
    return res;
  }

  // --- Protected club routes ---
  const protectedRoutes = ['/dashboard', '/tables', '/log', '/reports', '/settings', '/support', '/devices', '/staff', '/shifts', '/backups', '/summary', '/billing', '/clubs', '/conflicts', '/activity', '/dues', '/overview'];
  const isAuth = protectedRoutes.some(path =>
    pathname === path || pathname.startsWith(path + '/')
  );

  if (isAuth && !user) {
    return redirect('/login');
  }

  // The old Pro workspace was folded into the club pages: its all-clubs totals are on Clubs now.
  if (pathname === '/overview' || pathname.startsWith('/overview/')) {
    return redirect('/clubs');
  }

  // Redirect logged in users away from login page
  if (pathname.startsWith('/login') && user) {
    return redirect(isSuperAdmin ? '/admin' : '/dashboard');
  }

  return res;
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     */
    '/((?!_next/static|_next/image|favicon.ico).*)',
  ],
};
