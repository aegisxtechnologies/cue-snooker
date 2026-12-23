/** The one password rule: sign-up, the console's onboard form and its owner password reset all use it. The server checks the same numbers. */
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 72;

/** Plain-language reason a password is not acceptable, or null when it is. */
export function passwordProblem(value: string): string | null {
  if (value.length < PASSWORD_MIN) return `Use at least ${PASSWORD_MIN} characters.`;
  if (value.length > PASSWORD_MAX) return `Use at most ${PASSWORD_MAX} characters.`;
  return null;
}
