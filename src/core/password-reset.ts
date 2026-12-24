/**
 * Website "Forgot password?": Supabase emails a one-time code, the code signs the owner in for a moment, and that session sets
 * the new password once. These are the pure parts (input cleaning and plain-language messages) so they can be tested without a browser.
 * The phone app does the same three steps in apps/mobile/src/club-signup.ts. The Supabase "Reset password" email template must
 * contain {{ .Token }} for the code to appear in the email.
 */
export const RESET_CODE_MIN = 6;
export const RESET_CODE_MAX = 10;

export const RESET_WRONG_CODE = 'That code is wrong or has expired. Check the latest email, or send a new code.';

/** Only the digits of what was typed or pasted, capped so a long paste cannot fill the field. */
export function cleanResetCode(value: string): string {
  return value.replace(/\D/g, '').slice(0, RESET_CODE_MAX);
}

export function resetEmailProblem(value: string): string | null {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim()) && value.trim().length <= 254 ? null : 'Enter the email you registered with.';
}

/** The fields of a Supabase Auth error that matter here; the real error object has more. */
export interface AuthFault { code?: string | null; status?: number | null }

const RATE_LIMITED = 'Too many attempts. Wait a few minutes and try again.';
const SERVICE_PROBLEM = 'The service had a problem. Try again shortly.';

/** Asking for the code. Supabase answers the same whether or not the email has an account, so no case reveals that. */
export function resetRequestMessage(fault: AuthFault): string {
  if (fault.code === 'over_email_send_rate_limit' || fault.code === 'over_request_rate_limit') return RATE_LIMITED;
  if (fault.code === 'email_address_invalid' || fault.code === 'validation_failed') return 'Enter the email you registered with.';
  return (fault.status ?? 0) >= 500 ? SERVICE_PROBLEM : 'Couldn’t send a code. Wait a minute and try again.';
}

/** Checking the code. A wrong and an expired code look the same on purpose. */
export function resetVerifyMessage(fault: AuthFault): string {
  if (fault.code === 'over_request_rate_limit') return RATE_LIMITED;
  return (fault.status ?? 0) >= 500 ? SERVICE_PROBLEM : RESET_WRONG_CODE;
}

/** Saving the new password. */
export function resetSaveMessage(fault: AuthFault): string {
  if (fault.code === 'same_password') return 'Choose a password different from your old one.';
  if (fault.code === 'weak_password') return 'Choose a stronger password that is not a common one.';
  if (fault.code === 'over_request_rate_limit') return RATE_LIMITED;
  if (fault.code === 'session_expired' || fault.code === 'session_not_found' || fault.status === 401) return 'That code has expired. Start again and ask for a new code.';
  return (fault.status ?? 0) >= 500 ? SERVICE_PROBLEM : 'Couldn’t set the new password. Start again and ask for a new code.';
}
