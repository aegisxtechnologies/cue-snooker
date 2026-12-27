import { createServerClient } from '@supabase/ssr';
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

// No fallback address: when SUPER_ADMIN_EMAIL is unset, nobody is a super admin.
const SUPER_ADMIN_EMAIL = process.env.SUPER_ADMIN_EMAIL?.trim().toLowerCase() || null;

export async function middleware(req: NextRequest) {
  let res = NextResponse.next({ request: req });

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
          res = NextResponse.next({ request: req });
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
     * - api (API routes)
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     */
    '/((?!api|_next/static|_next/image|favicon.ico).*)',
  ],
};
