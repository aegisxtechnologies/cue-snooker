import { createMiddlewareClient } from '@supabase/auth-helpers-nextjs';
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

export async function middleware(req: NextRequest) {
  const res = NextResponse.next();
  const supabase = createMiddlewareClient({ req, res });
  
  // Refresh session if expired
  let { data: { session } } = await supabase.auth.getSession();

  // Support local mockup login session
  const mockSession = req.cookies.get('cuecloud-mock-session');
  if (mockSession?.value === 'true') {
    session = { user: { email: 'ahmed@gmail.com' } } as any;
  }

  const protectedRoutes = ['/dashboard', '/tables', '/log', '/reports', '/settings'];
  const isAuth = protectedRoutes.some(path => 
    req.nextUrl.pathname === path || req.nextUrl.pathname.startsWith(path + '/')
  );

  if (isAuth && !session) {
    return NextResponse.redirect(new URL('/login', req.url));
  }
  
  // Also redirect logged in users away from login page
  if (req.nextUrl.pathname.startsWith('/login') && session) {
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
