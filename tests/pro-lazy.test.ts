import assert from 'node:assert/strict';
import test from 'node:test';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import ts from 'typescript';
import { DEFAULT_PLANS, entitlementFor, type SubscriptionRecord } from '../src/core/entitlements';
import { DEV_TOOLS, clearProCache, proActiveFor, proCacheKey, readProCache, writeProCache } from '../apps/mobile/src/pro-gate';

const mobile = resolve(import.meta.dirname, '../apps/mobile/src');
const read = (name: string) => readFileSync(resolve(mobile, name), 'utf8');
const importsOf = (name: string) => {
  const source = ts.createSourceFile(name, read(name), ts.ScriptTarget.Latest, true);
  const statics: string[] = [], dynamics: string[] = [];
  const visit = (node: ts.Node): void => {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) statics.push(node.moduleSpecifier.text);
    if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword && ts.isStringLiteralLike(node.arguments[0])) dynamics.push((node.arguments[0] as ts.StringLiteral).text);
    ts.forEachChild(node, visit);
  };
  visit(source);
  return { statics, dynamics };
};
const filesUnder = (directory: string): string[] => readdirSync(directory, { withFileTypes: true }).flatMap(entry =>
  entry.isDirectory() ? filesUnder(resolve(directory, entry.name)) : /\.tsx?$/.test(entry.name) ? [resolve(directory, entry.name)] : []);

class MemoryStorage {
  private map = new Map<string, string>();
  getItem(key: string) { return this.map.get(key) ?? null; }
  setItem(key: string, value: string) { this.map.set(key, value); }
  removeItem(key: string) { this.map.delete(key); }
}
const T0 = Date.parse('2026-12-14T10:00:00Z'), DAY = 86_400_000;
const proEntitlement = (periodEndMs: number) => entitlementFor({
  ownerId: 'u1', planKey: 'pro_yearly', status: 'active', trialEndsAt: null, currentPeriodEnd: new Date(periodEndMs).toISOString(), provider: 'google_play', providerLabel: null,
  providerRef: null, priceSnapshotRs: 25000, discountCode: null, activeClubId: null, cancelledAt: null, trialUsed: true, createdAt: new Date(T0).toISOString(),
} satisfies SubscriptionRecord, DEFAULT_PLANS, T0);

test('Free start-up never imports a Pro screen: main.tsx loads them only through one lazy import', () => {
  const main = importsOf('main.tsx');
  assert.deepEqual(main.statics.filter(s => /(^|\/)pro(\/|-api|-dev)/.test(s)), [], 'no static import of anything under ./pro/ or the Pro API');
  assert.deepEqual(main.dynamics, ['./pro/ProRoutes']);
  assert.ok(main.statics.includes('./pro-gate'), 'the tiny gate is the only static Pro import');
  // Nothing outside the pro folder may import into it statically either, or the chunk would be pulled into the main bundle.
  for (const file of readdirSync(mobile).filter(f => /\.tsx?$/.test(f) && f !== 'main.tsx')) {
    const { statics } = importsOf(file);
    assert.deepEqual(statics.filter(s => s.startsWith('./pro/')), [], file + ' must not import ./pro/ statically');
  }
});

test('the start-up gate makes no network call and imports nothing from the Pro screens', () => {
  const text = read('pro-gate.ts');
  assert.ok(!/\bfetch\b|XMLHttpRequest|WebSocket|sendBeacon/.test(text), 'pro-gate.ts must not touch the network');
  assert.deepEqual(importsOf('pro-gate.ts').statics.filter(s => !s.includes('core/entitlements')), []);
});

test('on a Free phone (no cache) the gate says Free and does not call fetch', () => {
  const original = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = (() => { calls++; return Promise.reject(new Error('network is off')); }) as typeof fetch;
  try {
    const store = new MemoryStorage();
    assert.equal(proActiveFor('u1', T0, store), false);
    assert.equal(proActiveFor(undefined, T0, store), false);
    assert.equal(readProCache('u1', store), null);
  } finally { globalThis.fetch = original; }
  assert.equal(calls, 0);
  assert.equal(DEV_TOOLS, false, 'the flag is off outside a development build');
});

test('the cached flag fails closed: wrong owner, damage, expiry and the 7-day grace', () => {
  const store = new MemoryStorage();
  writeProCache('u1', proEntitlement(T0 + 100 * DAY), store, T0);
  assert.equal(proActiveFor('u1', T0, store), true);
  assert.equal(proActiveFor('someone-else', T0, store), false, 'another account on the same phone is Free');
  assert.equal(proActiveFor('u1', T0 + 100 * DAY + 7 * DAY, store), true, 'still Pro on the last grace instant');
  assert.equal(proActiveFor('u1', T0 + 100 * DAY + 7 * DAY + 1, store), false, 'Free once the grace is over');
  store.setItem(proCacheKey('u1'), '{not json'); assert.equal(proActiveFor('u1', T0, store), false);
  store.setItem(proCacheKey('u1'), JSON.stringify({ ownerId: 'u2', entitlement: proEntitlement(T0 + DAY), checkedAt: 'x' })); assert.equal(proActiveFor('u1', T0, store), false);
  writeProCache('u1', { ...proEntitlement(T0 + DAY), pro: false, state: 'paused' }, store); assert.equal(proActiveFor('u1', T0, store), false, 'paused is Free');
  writeProCache('u1', proEntitlement(T0 + DAY), store); clearProCache('u1', store); assert.equal(proActiveFor('u1', T0, store), false);
});

test('dev-only code is reachable only through the compile-time flag', () => {
  for (const file of filesUnder(mobile)) {
    const rel = file.slice(mobile.length + 1).replace(/\\/g, '/');
    const { statics } = importsOf(rel);
    assert.ok(!statics.some(s => /pro-dev-fake/.test(s)), rel + ' must not import the dev fake statically');
  }
  const api = read('pro/pro-api.ts');
  assert.equal((api.match(/import\('\.\/pro-dev-fake'\)/g) ?? []).length, 1, 'one lazy import of the fake');
  assert.match(api, /typeof __CUE_DEV_TOOLS__ === 'undefined' \|\| !__CUE_DEV_TOOLS__/, 'and it is guarded by the compile-time flag');
  // The free-trial wording is chosen only when DEV_TOOLS is on. A release build shows a working "Start Pro" button: the server
  // starts Pro, or (manual billing) the phone sends CueCloud a request to start it. It is never a disabled "Coming soon".
  const upgrade = read('pro/ProUpgrade.tsx');
  const dev = upgrade.search(/DEV_TOOLS\s*\?\s*\(trialDays/), trial = upgrade.search(/Start \$\{trialDays\}-day trial/), release = upgrade.search(/:\s*paused \? 'Restart Pro' : 'Start Pro'/);
  assert.ok(dev > 0 && trial > dev && release > trial, `trial wording sits inside the DEV_TOOLS branch, before the release label (${dev}, ${trial}, ${release})`);
  assert.doesNotMatch(upgrade, /Coming soon/);
  assert.match(upgrade, /BILLING_MANUAL[\s\S]{0,400}requestPro\(/, 'manual billing sends CueCloud a request instead of failing');
  assert.doesNotMatch(read('pro/ProWelcome.tsx'), /Coming soon/);
  // Phone code never carries server secrets.
  for (const file of filesUnder(mobile)) assert.ok(!/SERVICE_ROLE|DATABASE_URL|SUPER_ADMIN|DEVICE_SYNC_SECRET/.test(readFileSync(file, 'utf8')), file + ' must not mention server secrets');
});

test('Pro screens use the server price list, not hard-coded prices or the mockup placeholder copy', () => {
  for (const file of filesUnder(resolve(mobile, 'pro'))) {
    const text = readFileSync(file, 'utf8');
    assert.ok(!/2,?500|25,?000/.test(text), file + ' must not hard-code a price');
    assert.ok(!/Example pricing|to be confirmed/i.test(text), file + ' must not carry mockup-only copy');
  }
});
