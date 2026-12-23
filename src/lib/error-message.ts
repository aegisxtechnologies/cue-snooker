/**
 * The message carried by a caught value, or undefined when it has none.
 * A `catch (error)` variable is `unknown`; this reads `.message` without a cast to `any`.
 */
export function errorMessage(error: unknown): string | undefined {
  if (typeof error === 'object' && error !== null && 'message' in error && typeof error.message === 'string') return error.message;
  return undefined;
}
