import { createMiddlewareClient } from '@supabase/auth-helpers-nextjs';
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

const SUPER_ADMIN_EMAIL = process.env.SUPER_ADMIN_EMAIL || 'abdullah@gmail.com';

export async function middleware(req: NextRequest) {
  const res = NextResponse.next();
  const supabase = createMiddlewareClient({ req, res });
  
  // Refresh session if expired
  let { data: { session } } = await supabase.auth.getSession();

  // Support local mockup login session
  const mockSession = req.cookies.get('cuecloud-mock-session');
  if (mockSession?.value === 'true') {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    session = { user: { email: 'ahmed@gmail.com' } } as any;
  }

  const pathname = req.nextUrl.pathname;

  // --- Admin route protection ---
  if (pathname.startsWith('/admin')) {
    if (!session) {
      return NextResponse.redirect(new URL('/login', req.url));
    }
    if (session.user?.email !== SUPER_ADMIN_EMAIL) {
      return NextResponse.redirect(new URL('/login', req.url));
    }
    return res;
  }

  // --- Suspended page (public) ---
  if (pathname === '/suspended') {
    return res;
  }

  // --- Protected club routes ---
  const protectedRoutes = ['/dashboard', '/tables', '/log', '/reports', '/settings'];
  const isAuth = protectedRoutes.some(path => 
    pathname === path || pathname.startsWith(path + '/')
  );

  if (isAuth && !session) {
    return NextResponse.redirect(new URL('/login', req.url));
  }
  
  // Redirect logged in users away from login page
  if (pathname.startsWith('/login') && session) {
    // Super admin goes to admin panel
    if (session.user?.email === SUPER_ADMIN_EMAIL) {
      return NextResponse.redirect(new URL('/admin', req.url));
    }
    return NextResponse.redirect(new URL('/dashboard', req.url));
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
