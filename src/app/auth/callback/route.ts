import { NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase-server';

/**
 * Landing route for the email-confirmation link. Exchanges the one-time code
 * for a session cookie, then sends the user on. A missing or rejected code goes
 * back to /login rather than into the app, so a stale link fails visibly.
 */
export async function GET(request: Request) {
  const requestUrl = new URL(request.url);
  const code = requestUrl.searchParams.get('code');

  if (!code) {
    return NextResponse.redirect(new URL('/login?error=missing_code', request.url));
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);

  if (error) {
    return NextResponse.redirect(new URL('/login?error=link_invalid', request.url));
  }

  return NextResponse.redirect(new URL('/dashboard', request.url));
}
