import assert from 'node:assert/strict';
import test from 'node:test';
import { newNonce, pageContentSecurityPolicy } from '../src/core/csp';

test('page policy: scripts need the nonce, no inline or eval in production, sign-in service allowed', () => {
  const policy = pageContentSecurityPolicy({ nonce: 'abc123', supabaseUrl: 'https://demo.supabase.co/some/path' });
  const script = policy.split('; ').find(part => part.startsWith('script-src'))!;
  assert.equal(script, "script-src 'self' 'nonce-abc123' 'strict-dynamic'");
  assert.ok(!script.includes('unsafe-inline') && !script.includes('unsafe-eval'));
  assert.ok(policy.includes("connect-src 'self' https://demo.supabase.co wss://demo.supabase.co"));
  for (const part of ["object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'"]) assert.ok(policy.includes(part), part);
});

test('page policy: eval only for the development server, and a bad sign-in address is left out', () => {
  assert.ok(pageContentSecurityPolicy({ nonce: 'n', dev: true }).includes("'strict-dynamic' 'unsafe-eval'"));
  assert.ok(pageContentSecurityPolicy({ nonce: 'n', supabaseUrl: 'not a url' }).includes("connect-src 'self'; "));
});

test('nonces are fresh and base64', () => {
  const a = newNonce(), b = newNonce();
  assert.notEqual(a, b);
  assert.match(a, /^[A-Za-z0-9+/]{22}==$/);
});
