import assert from 'node:assert/strict';
import test from 'node:test';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import ts from 'typescript';
import { PAYMENT_MANUAL } from '../apps/mobile/src/pro-gate';
import { paymentCacheKey, readPaymentCache, staleSince, writePaymentCache, clearPaymentCache } from '../apps/mobile/src/pro/payment-cache';
import type { PaymentInfoDto } from '../src/core/pro-payments';

const mobile = resolve(import.meta.dirname, '../apps/mobile/src');
const filesUnder = (directory: string): string[] => readdirSync(directory, { withFileTypes: true }).flatMap(entry =>
  entry.isDirectory() ? filesUnder(resolve(directory, entry.name)) : /\.tsx?$/.test(entry.name) ? [resolve(directory, entry.name)] : []);
const rel = (file: string) => file.slice(mobile.length + 1).replace(/\\/g, '/');

/** Every piece of text a file could put on screen or send: string literals, template text and JSX text. Comments are not included. */
function textsOf(file: string): string[] {
  const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const out: string[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isJsxText(node) || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)) out.push(node.text);
    ts.forEachChild(node, visit);
  };
  visit(source);
  return out;
}
const filesWith = (needle: RegExp) => filesUnder(mobile).filter(file => textsOf(file).some(text => needle.test(text))).map(rel).sort();

class MemoryStorage {
  map = new Map<string, string>();
  getItem(key: string) { return this.map.get(key) ?? null; }
  setItem(key: string, value: string) { this.map.set(key, value); }
  removeItem(key: string) { this.map.delete(key); }
}
const T0 = Date.parse('2027-01-17T10:00:00Z'), DAY = 86_400_000;
const info: PaymentInfoDto = {
  manualPayments: true, amountRs: 1, dueDate: '2027-01-27T10:00:00.000Z', code: 'CC-0001', whatsappNumber: '03000000009', messageTemplate: 'x {code}',
  methods: [{ key: 'easypaisa', number: '03000000001', title: 'Dev Account' }],
};

test('the payment flag is a compile-time constant that is off when the build tool did not set it', () => {
  assert.equal(PAYMENT_MANUAL, false);
  const gate = readFileSync(resolve(mobile, 'pro-gate.ts'), 'utf8');
  assert.match(gate, /typeof __CUE_PAYMENT_UI__ !== 'undefined' && __CUE_PAYMENT_UI__ === 'manual'/);
  const config = readFileSync(resolve(mobile, '../vite.config.ts'), 'utf8');
  assert.match(config, /__CUE_PAYMENT_UI__: JSON\.stringify\(paymentUi\(mode\)\)/);
  assert.match(config, /return !wanted && mode === 'development' \? 'manual' : 'off';/, 'unset means manual only in development builds, off in every production build');
});

test('payment instructions live only in the files that the flag removes: HowToPay is reachable only through the flag', () => {
  // (pro-dev-fake.ts names a method for its pretend payment row; it exists only in development builds, see pro-lazy.test.ts.)
  assert.deepEqual(filesWith(/Easypaisa|JazzCash|IBAN/), ['pro/HowToPay.tsx', 'pro/pro-dev-fake.ts']);
  assert.deepEqual(filesWith(/How to pay/), ['pro/HowToPay.tsx', 'pro/ManualBilling.tsx']);
  assert.deepEqual(filesWith(/Last paid with|Already paid\?/), ['pro/ManualBilling.tsx']);
  const importers = filesUnder(mobile).filter(file => /['"]\.\/HowToPay['"]/.test(readFileSync(file, 'utf8'))).map(rel);
  assert.deepEqual(importers, ['pro/ProRoutes.tsx'], 'only the router imports it');
  assert.match(readFileSync(resolve(mobile, 'pro/ProRoutes.tsx'), 'utf8'), /const HowToPay = PAYMENT_MANUAL \? lazy\(\(\) => import\('\.\/HowToPay'\)\) : null;/);
  // The one request for payment details is made only under the flag.
  assert.match(readFileSync(resolve(mobile, 'pro/payment-refresh.ts'), 'utf8'), /PAYMENT_MANUAL \? await fetchPaymentInfo\(auth\)/);
  const callers = filesUnder(mobile).filter(file => /\bfetchPaymentInfo\(/.test(readFileSync(file, 'utf8'))).map(rel);
  assert.deepEqual(callers, ['pro/payment-refresh.ts', 'pro/pro-api.ts'].sort());
});

test('no payment number or account is in the app source; only obviously fake dev values exist, in the dev fake', () => {
  for (const file of filesUnder(mobile)) {
    const text = readFileSync(file, 'utf8');
    const numbers = text.match(/\b03\d{9}\b|\+923\d{9}/g) ?? [];
    const accounts = text.match(/\bPK\d{2}[A-Z0-9]{20}\b/g) ?? [];
    if (!numbers.length && !accounts.length) continue;
    assert.equal(rel(file), 'pro/pro-dev-fake.ts', `${rel(file)} must not contain payment numbers`);
    for (const number of numbers) assert.match(number, /^0300000000\d$/, 'dev numbers are obviously fake');
    for (const account of accounts) assert.equal(account, 'PK00DEVB0000000000000000');
  }
});

test('the phone caches payments for offline use: round trip, wrong owner, damage and the one-day "Last updated" rule', () => {
  const store = new MemoryStorage();
  assert.equal(readPaymentCache('u1', store), null);
  writePaymentCache('u1', { payments: [{ id: 'p1', date: '2027-01-14T00:00:00.000Z', label: 'JazzCash', amountRs: 1 }], info }, T0, store);
  const back = readPaymentCache('u1', store)!;
  assert.equal(back.payments?.[0].id, 'p1'); assert.equal(back.info?.code, 'CC-0001'); assert.equal(back.fetchedAt, new Date(T0).toISOString());
  assert.equal(readPaymentCache('someone-else', store), null, 'another account on the same phone sees nothing');
  assert.equal(staleSince(back, T0 + DAY), null, 'exactly a day old is not yet stale');
  assert.equal(staleSince(back, T0 + DAY + 1), back.fetchedAt);
  assert.equal(staleSince(null, T0), null);
  // Damage is dropped part by part and never trusted.
  store.setItem(paymentCacheKey('u1'), JSON.stringify({ ownerId: 'u1', fetchedAt: new Date(T0).toISOString(), payments: [{ id: 5 }], info: { methods: 'nope' } }));
  const damaged = readPaymentCache('u1', store)!;
  assert.equal(damaged.payments, null); assert.equal(damaged.info, null);
  store.setItem(paymentCacheKey('u1'), '{not json'); assert.equal(readPaymentCache('u1', store), null);
  store.setItem(paymentCacheKey('u1'), JSON.stringify({ ownerId: 'u2', fetchedAt: new Date(T0).toISOString(), payments: [], info: null })); assert.equal(readPaymentCache('u1', store), null);
  store.setItem(paymentCacheKey('u1'), JSON.stringify({ ownerId: 'u1', fetchedAt: 'yesterday', payments: [], info: null })); assert.equal(readPaymentCache('u1', store), null);
  writePaymentCache('u1', { payments: [], info: null }, T0, store); clearPaymentCache('u1', store); assert.equal(readPaymentCache('u1', store), null);
});
