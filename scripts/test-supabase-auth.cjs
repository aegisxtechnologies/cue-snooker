// Verifies the Supabase Auth wiring against the configured project.
// Creates one throwaway unconfirmed user. Never prints passwords or tokens.
// Run: node scripts/test-supabase-auth.cjs
const assert = require('node:assert/strict');
const { randomBytes, randomUUID } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

function env() {
  const file = path.join(__dirname, '..', '.env.local');
  const values = {};
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const match = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
    if (match) values[match[1]] = match[2];
  }
  return values;
}

const config = env();
const url = config.NEXT_PUBLIC_SUPABASE_URL;
const key = config.NEXT_PUBLIC_SUPABASE_ANON_KEY;
assert.ok(url && key, 'NEXT_PUBLIC_SUPABASE_URL and _ANON_KEY must be set in .env.local');

const headers = { apikey: key, 'Content-Type': 'application/json' };
const post = async (route, body) => {
  const response = await fetch(url + route, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30000)
  });
  return { status: response.status, data: await response.json().catch(() => ({})) };
};

async function main() {
  // Resend's test inbox accepts any +label and never bounces, so it doesn't hurt
// the sending domain's reputation the way a made-up address would.
const email = process.env.AUTH_TEST_EMAIL ?? `delivered+cue-${randomUUID().slice(0, 8)}@resend.dev`;
  const password = randomBytes(18).toString('base64url');
  const results = [];

  // 1. Project reachable and email sign-in enabled.
  const settings = await fetch(url + '/auth/v1/settings', { headers });
  const config = await settings.json();
  assert.equal(settings.status, 200);
  results.push(`settings: email=${config.external.email} autoconfirm=${config.mailer_autoconfirm} signup_disabled=${config.disable_signup}`);

  // 2. Supported sign-up creates a user carrying club metadata.
  const signUp = await post('/auth/v1/signup', {
    email,
    password,
    data: { clubName: 'Throwaway QA club', city: 'Rawalpindi', fullName: 'QA Tester', phone: '03000000000' }
  });
  const rateLimited = signUp.data.error_code === 'over_email_send_rate_limit';
  results.push(`signup: status=${signUp.status} id=${signUp.data.id ? 'created' : 'none'} confirmed=${signUp.data.confirmed_at ?? 'no'}${rateLimited ? ' (BLOCKED: project email rate limit reached; configure custom SMTP)' : ''}${signUp.status >= 400 ? ` error=${signUp.data.error_code ?? ''} ${signUp.data.msg ?? signUp.data.message ?? signUp.data.error_description ?? ''}` : ''}`);

  // 3. An unconfirmed account must not be able to sign in.
  const signIn = await post('/auth/v1/token?grant_type=password', { email, password });
  results.push(`signin_unconfirmed: status=${signIn.status} code=${signIn.data.error_code ?? signIn.data.error ?? 'none'}`);
  assert.notEqual(signIn.status, 200, 'An unconfirmed account was able to sign in');

  // 4. A wrong password must be rejected.
  const wrong = await post('/auth/v1/token?grant_type=password', { email, password: 'not-the-password' });
  results.push(`signin_wrongpw: status=${wrong.status}`);
  assert.notEqual(wrong.status, 200);

  // 5. The public key must not reach club tables over PostgREST.
  //
  //    A 200 with [] is ambiguous on its own: it means either RLS is denying every
  //    row, or the table is simply empty. Once prisma/rls-policies.sql is applied the
  //    grants are revoked too, so the answer becomes an unambiguous permission error.
  let reachable = 0;
  for (const table of ['Club', 'User', 'Session', 'GameLog', 'AuditLog']) {
    const response = await fetch(`${url}/rest/v1/${table}?select=*&limit=1`, {
      headers: { ...headers, Authorization: `Bearer ${key}` }
    });
    const body = await response.json().catch(() => null);
    const rows = Array.isArray(body) ? body.length : null;
    if (response.ok) reachable += 1;
    results.push(
      `rest ${table}: status=${response.status} ` +
      (rows === null ? `refused (${body?.code ?? body?.message ?? 'no rows'})` : `rows=${rows}`)
    );
    assert.ok(rows === null || rows === 0, `${table} leaked rows to the public key`);
  }

  console.log(results.join('\n'));

  if (reachable > 0) {
    console.log(
      `\nRLS UNCONFIRMED: ${reachable} table(s) still answer the publishable key with 200.\n` +
      'Empty results prove nothing while the tables hold no rows. Apply\n' +
      '  psql "$DIRECT_URL" -f prisma/rls-policies.sql\n' +
      'then re-run this script: those tables should be refused outright.'
    );
  } else {
    console.log('\nRLS CONFIRMED: every club table refuses the publishable key.');
  }

  console.log(`\nThrowaway account attempted: ${email}`);
  console.log('If it was created it is unconfirmed, cannot sign in, and provisions no club.');
  console.log('Remove it under Authentication > Users.');
}

main().catch(error => { console.error('FAILED:', error.message); process.exit(1); });
