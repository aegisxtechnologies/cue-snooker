'use client';

import { createSupabaseBrowserClient } from './supabase-browser';

export class ProClientError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string) { super(message); }
}

/**
 * Calls one of the Pro / owner APIs (the ones the phone app uses) from the website. They take the owner's short-lived sign-in token
 * as a Bearer token rather than the website's cookie, so the token of the person who is signed in here is sent.
 */
export async function proApi<T>(path: string, method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' = 'GET', body?: object): Promise<T> {
  const { data } = await createSupabaseBrowserClient().auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new ProClientError('Your sign-in expired. Sign in again.', 401, 'AUTH_REQUIRED');
  let response: Response;
  try {
    response = await fetch(path, {
      method, cache: 'no-store', signal: AbortSignal.timeout(20000),
      headers: { Authorization: 'Bearer ' + token, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch { throw new ProClientError('No connection. Connect to the internet and try again.', 0); }
  const json = await response.json().catch(() => ({})) as { error?: string; code?: string } & Record<string, unknown>;
  if (!response.ok) throw new ProClientError(json.error ?? 'Something went wrong. Try again.', response.status, json.code);
  return json as T;
}
