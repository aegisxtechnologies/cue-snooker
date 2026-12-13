import { NextResponse } from 'next/server';

/**
 * Retired endpoint.
 *
 * This route used to INSERT directly into auth.users and auth.identities over a
 * privileged database connection, setting email_confirmed_at = now(). That bypassed
 * GoTrue's email verification, password policy and rate limits, and let anyone
 * register an address they do not control.
 *
 * Registration now goes through the supported Supabase Auth sign-up flow in
 * src/app/(auth)/register/page.tsx. The club, its tables and the owner record are
 * provisioned in getClubContext() on the first authenticated request after the
 * user confirms their email.
 */
export async function POST() {
  return NextResponse.json(
    { error: 'This endpoint has been removed. Register through the sign-up page.' },
    { status: 410 }
  );
}
