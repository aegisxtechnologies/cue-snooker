// Club owner sign-up against Supabase Auth, the same flow as the website's /register page.
// Only the publishable (anon) key ships in the app. It can create unconfirmed accounts and
// nothing else: every club table refuses it (RLS + revoked grants). The club itself is
// provisioned server-side from this metadata the first time the confirmed owner signs in.

const SUPABASE_URL = (import.meta.env.NEXT_PUBLIC_SUPABASE_URL as string | undefined)?.replace(/\/+$/, '');
const SUPABASE_KEY = import.meta.env.NEXT_PUBLIC_SUPABASE_ANON_KEY as string | undefined;
// Where the confirmation link lands. Unset means Supabase's configured Site URL.
const REDIRECT_URL = import.meta.env.VITE_AUTH_REDIRECT_URL as string | undefined;

export const MIN_PASSWORD = 8;

export type ClubSignUp = { clubName: string; city: string; fullName: string; phone: string; email: string; password: string };
export type SignUpResult = { status: 'check_inbox' | 'signed_in'; email: string };

export const signUpConfigured = () => !!SUPABASE_URL && !!SUPABASE_KEY;

const messages: Record<string, string> = {
  user_already_exists: 'An account with this email already exists. Sign in on the website instead.',
  email_exists: 'An account with this email already exists. Sign in on the website instead.',
  weak_password: `Choose a stronger password (at least ${MIN_PASSWORD} characters, not a common one).`,
  over_email_send_rate_limit: 'Too many sign-ups right now. Wait a few minutes and try again.',
  over_request_rate_limit: 'Too many attempts. Wait a few minutes and try again.',
  email_address_invalid: 'That email address can’t receive mail. Use a real inbox.',
  validation_failed: 'Check the email address and password.',
  signup_disabled: 'New sign-ups are currently closed.',
};

export function validateSignUp(input: ClubSignUp): string | null {
  if (input.clubName.trim().length < 2) return 'Enter your club name.';
  if (input.fullName.trim().length < 2) return 'Enter your name.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email.trim())) return 'Enter a valid email address.';
  if (input.password.length < MIN_PASSWORD) return `Password must be at least ${MIN_PASSWORD} characters.`;
  return null;
}

export async function signUpClub(input: ClubSignUp, fetcher: typeof fetch = fetch): Promise<SignUpResult> {
  if (!signUpConfigured()) throw new Error('Sign-up isn’t available in this build.');
  const invalid = validateSignUp(input);
  if (invalid) throw new Error(invalid);
  const email = input.email.trim().toLowerCase();
  const query = REDIRECT_URL ? '?redirect_to=' + encodeURIComponent(REDIRECT_URL) : '';
  let response: Response;
  try {
    response = await fetcher(`${SUPABASE_URL}/auth/v1/signup${query}`, {
      method: 'POST',
      headers: { apikey: SUPABASE_KEY!, Authorization: `Bearer ${SUPABASE_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email,
        password: input.password,
        data: { clubName: input.clubName.trim(), city: input.city.trim(), fullName: input.fullName.trim(), phone: input.phone.trim() },
      }),
    });
  } catch {
    throw new Error('No connection. Connect to the internet and try again.');
  }
  const body = await response.json().catch(() => ({})) as Record<string, any>;
  if (!response.ok) {
    const code = body.error_code ?? body.code;
    throw new Error(messages[code] ?? (response.status >= 500 ? 'The sign-up service had a problem. Try again shortly.' : 'Sign-up failed. Check your details and try again.'));
  }
  // With email confirmation on, Supabase returns the user without a session. If the email is
  // already registered it returns an obfuscated user with no identities; treat that the same
  // way so the form never reveals which emails have accounts.
  return { status: body.access_token ? 'signed_in' : 'check_inbox', email };
}
