// Club owner sign-up against Supabase Auth, the same flow as the website's /register page.
// Only the publishable (anon) key ships in the app. It can create unconfirmed accounts and
// nothing else: every club table refuses it (RLS + revoked grants). The club itself is
// provisioned server-side from this metadata the first time the confirmed owner signs in.

// `env` is optional so the module also loads under the Node test runner, where import.meta.env is not defined.
const ENV = (import.meta as { env?: Record<string, string | undefined> }).env ?? {};
let SUPABASE_URL = ENV.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/+$/, '');
let SUPABASE_KEY = ENV.NEXT_PUBLIC_SUPABASE_ANON_KEY;
// Where the confirmation link lands. Unset means Supabase's configured Site URL.
const REDIRECT_URL = ENV.VITE_AUTH_REDIRECT_URL;
/** Tests only: point the auth calls at a mocked endpoint. The real app reads the build-time values above. */
export function setAuthConfigForTests(url: string, key: string) { SUPABASE_URL = url; SUPABASE_KEY = key; }

export const MIN_PASSWORD = 8;

export type ClubSignUp = { clubName: string; city: string; fullName: string; phone: string; email: string; password: string };
export type SignUpResult = { status: 'check_inbox' | 'signed_in' | 'already_registered'; email: string };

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

/** `cityRequired` is for the Free sign-up, which has to know the city. The staff and Pro form leaves it optional. */
export function validateSignUp(input: ClubSignUp, options: { cityRequired?: boolean } = {}): string | null {
  if (input.clubName.trim().length < 2) return 'Enter your club name.';
  if (options.cityRequired && input.city.trim().length < 2) return 'Enter your city.';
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
  // With email confirmation on, Supabase returns the user without a session. For an email
  // that's already confirmed it returns a placeholder user with no identities and sends
  // nothing, so waiting for a code would be pointless.
  if (!body.access_token && Array.isArray(body.identities) && body.identities.length === 0) return { status: 'already_registered', email };
  return { status: body.access_token ? 'signed_in' : 'check_inbox', email };
}

async function authPost(path: string, payload: object, fetcher: typeof fetch) {
  if (!signUpConfigured()) throw new Error('Sign-up isn’t available in this build.');
  let response: Response;
  try {
    response = await fetcher(`${SUPABASE_URL}/auth/v1/${path}`, {
      method: 'POST',
      headers: { apikey: SUPABASE_KEY!, Authorization: `Bearer ${SUPABASE_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch {
    throw new Error('No connection. Connect to the internet and try again.');
  }
  return { response, body: await response.json().catch(() => ({})) as Record<string, any> };
}

/** Who signed in: enough to label the club on this phone. Tokens are not kept. */
export type AccountProfile = { userId: string; email: string; clubName: string; city: string };
function profileOf(user: Record<string, any>): AccountProfile {
  const meta = user.user_metadata ?? {};
  return { userId: String(user.id), email: String(user.email ?? ''), clubName: String(meta.clubName ?? '').trim(), city: String(meta.city ?? '').trim() };
}

/** Free-tier sign-in: checks the email and password with Supabase and returns the profile. */
export const WRONG_SIGN_IN = 'Wrong email or password. Check them and try again, or reset your password.';
export const WRONG_CODE = 'That code is wrong or has expired. Check it, or ask for a new one.';
export async function signInAccount(email: string, password: string, fetcher: typeof fetch = fetch): Promise<AccountProfile> {
  const { body } = await passwordGrant(email, password, fetcher, WRONG_SIGN_IN);
  return profileOf(body.user ?? {});
}

async function passwordGrant(email: string, password: string, fetcher: typeof fetch, wrong = 'Email or password is incorrect.') {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) throw new Error('Enter the email you registered with.');
  if (!password) throw new Error('Enter your password.');
  const { response, body } = await authPost('token?grant_type=password', { email: email.trim().toLowerCase(), password }, fetcher);
  if (response.ok && typeof body.access_token === 'string' && body.user) return { response, body };
  const code = body.error_code ?? body.code;
  if (code === 'email_not_confirmed') throw new Error('Confirm your email with the code we sent before signing in.');
  if (code === 'invalid_credentials') throw new Error(wrong);
  throw new Error(messages[code] ?? 'Sign-in failed. Try again.');
}

/** Normalises what people paste: spaces, dashes and other non-digits are dropped. */
export const cleanCode = (value: string) => value.replace(/\D/g, '').slice(0, 10);

// Confirms the account with the one-time code from the email ({{ .Token }} in the
// Supabase "Confirm signup" template). The returned session is deliberately discarded:
// the app's own sign-in is staff accounts, and the club is provisioned on the owner's
// first website sign-in. Nothing from Supabase is stored on the device.
export async function verifySignUpCode(email: string, code: string, fetcher: typeof fetch = fetch): Promise<AccountProfile> {
  return (await verifySignUp(email, code, fetcher)).profile;
}

/**
 * The same confirmation, for the Free sign-up screen, which also gets the short-lived access token back. The caller may use it
 * for the one request the owner agreed to on the sign-up screen (the first "share my area and basic usage" snapshot) and must
 * then drop it. It is never stored.
 */
export async function verifySignUp(email: string, code: string, fetcher: typeof fetch = fetch): Promise<{ profile: AccountProfile; token: string }> {
  const token = cleanCode(code);
  if (token.length < 6) throw new Error('Enter the code from the email.');
  const { response, body } = await authPost('verify', { type: 'signup', email: email.trim().toLowerCase(), token }, fetcher);
  if (response.ok && typeof body.access_token === 'string' && body.user) return { profile: profileOf(body.user), token: body.access_token };
  const code_ = body.error_code ?? body.code;
  if (code_ === 'over_request_rate_limit') throw new Error(messages.over_request_rate_limit);
  throw new Error(WRONG_CODE);
}

/**
 * Password reset for a signed-out owner, in three calls: Supabase emails a one-time code, the code is
 * exchanged for a short-lived token, and that token sets the new password once. The token only lives in
 * the caller's memory; nothing from Supabase is stored on the device. The Supabase "Reset password" email
 * template must include {{ .Token }} for the code to appear in the email.
 */
export async function requestPasswordReset(email: string, fetcher: typeof fetch = fetch): Promise<void> {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) throw new Error('Enter the email you registered with.');
  const { response, body } = await authPost('recover', { email: email.trim().toLowerCase() }, fetcher);
  if (response.ok) return; // Supabase answers the same whether or not the email has an account.
  const code = body.error_code ?? body.code;
  throw new Error(messages[code] ?? (response.status >= 500 ? 'The service had a problem. Try again shortly.' : 'Couldn’t send a code. Wait a minute and try again.'));
}

export async function verifyRecoveryCode(email: string, code: string, fetcher: typeof fetch = fetch): Promise<string> {
  const token = cleanCode(code);
  if (token.length < 6) throw new Error('Enter the code from the email.');
  const { response, body } = await authPost('verify', { type: 'recovery', email: email.trim().toLowerCase(), token }, fetcher);
  if (response.ok && typeof body.access_token === 'string') return body.access_token;
  const code_ = body.error_code ?? body.code;
  if (code_ === 'over_request_rate_limit') throw new Error(messages.over_request_rate_limit);
  throw new Error(WRONG_CODE);
}

export async function setRecoveredPassword(accessToken: string, next: string, fetcher: typeof fetch = fetch): Promise<void> {
  if (next.length < MIN_PASSWORD) throw new Error(`New password must be at least ${MIN_PASSWORD} characters.`);
  if (!signUpConfigured()) throw new Error('Sign-up isn’t available in this build.');
  let response: Response;
  try {
    response = await fetcher(`${SUPABASE_URL}/auth/v1/user`, {
      method: 'PUT',
      headers: { apikey: SUPABASE_KEY!, Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: next }),
    });
  } catch {
    throw new Error('No connection. Connect to the internet and try again.');
  }
  if (response.ok) return;
  const body = await response.json().catch(() => ({})) as Record<string, any>;
  const code = body.error_code ?? body.code;
  if (code === 'same_password') throw new Error('Choose a password different from your old one.');
  throw new Error(messages[code] ?? (response.status >= 500 ? 'The service had a problem. Try again shortly.' : 'Couldn’t set the new password. Ask for a new code and try again.'));
}

/** CueCloud server the owner signs in through. Build-time; the sign-in form can override it. */
export const DEFAULT_SERVER_URL = ENV.VITE_CUE_SERVER_URL ?? '';

/**
 * Exchanges the owner's website email and password for a short-lived Supabase access token.
 * The token is handed straight to the CueCloud server and is not stored on the device.
 */
export async function ownerAccessToken(email: string, password: string, fetcher: typeof fetch = fetch, expectedOwnerId?: string): Promise<string> {
  const { body } = await passwordGrant(email, password, fetcher);
  if (expectedOwnerId && body.user.id !== expectedOwnerId) throw new Error('Sign in with the account already saved on this phone.');
  return body.access_token;
}

/**
 * Changes the signed-in owner's password. The current password is checked first with a fresh
 * password sign-in; the short-lived access token it returns is used once for the update and
 * then dropped. Nothing from Supabase is stored on the device.
 */
export async function changeAccountPassword(email: string, current: string, next: string, fetcher: typeof fetch = fetch): Promise<void> {
  if (!current) throw new Error('Enter your current password.');
  if (next.length < MIN_PASSWORD) throw new Error(`New password must be at least ${MIN_PASSWORD} characters.`);
  if (next === current) throw new Error('Choose a password different from the current one.');
  const grant = await authPost('token?grant_type=password', { email: email.trim().toLowerCase(), password: current }, fetcher);
  if (!grant.response.ok || typeof grant.body.access_token !== 'string') {
    const code = grant.body.error_code ?? grant.body.code;
    if (code === 'invalid_credentials') throw new Error('Current password is incorrect.');
    throw new Error(messages[code] ?? 'Couldn’t check your current password. Try again.');
  }
  let response: Response;
  try {
    response = await fetcher(`${SUPABASE_URL}/auth/v1/user`, {
      method: 'PUT',
      headers: { apikey: SUPABASE_KEY!, Authorization: `Bearer ${grant.body.access_token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: next }),
    });
  } catch {
    throw new Error('No connection. Connect to the internet and try again.');
  }
  if (response.ok) return;
  const body = await response.json().catch(() => ({})) as Record<string, any>;
  const code = body.error_code ?? body.code;
  if (code === 'same_password') throw new Error('Choose a password different from the current one.');
  throw new Error(messages[code] ?? (response.status >= 500 ? 'The service had a problem. Try again shortly.' : 'Couldn’t change the password. Try again.'));
}

export async function resendSignUpCode(email: string, fetcher: typeof fetch = fetch): Promise<void> {
  const query = REDIRECT_URL ? '?redirect_to=' + encodeURIComponent(REDIRECT_URL) : '';
  const { response, body } = await authPost('resend' + query, { type: 'signup', email: email.trim().toLowerCase() }, fetcher);
  if (response.ok) return;
  const code = body.error_code ?? body.code;
  throw new Error(messages[code] ?? 'Couldn’t send a new code. Wait a minute and try again.');
}
