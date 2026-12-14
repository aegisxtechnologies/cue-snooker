import assert from 'node:assert/strict';
import test from 'node:test';
import { StubProvider } from '../src/core/billing';
import {
  DEFAULT_PLANS, entitlementFor, OFFLINE_GRACE_DAYS, paymentLateness, ProError, type SubscriptionRecord,
} from '../src/core/entitlements';
import {
  emptyPaymentSettings, ensurePaymentCode, fillTemplate, getPaymentInfo, groupAccount, groupMobile, InMemoryPaymentStore, listOwnerPayments,
  normalizeIban, normalizePkMobile, paymentChanges, templateProblem, usableMethods, validatePaymentSettings, waDigits, type PaymentDeps, type PaymentSettings,
} from '../src/core/pro-payments';
import { InMemoryProStore } from '../src/core/pro-service';

const T0 = Date.parse('2027-01-17T10:00:00Z'), DAY = 86_400_000;
// Obviously fake details, the same style as prisma/pro-dev-seed.sql. Nothing here belongs to anyone.
const fakeSettings = (): PaymentSettings => ({
  whatsappNumber: '03000000009', messageTemplate: 'Hi, I paid Rs {amount} for {club}. Code {code}.',
  easypaisa: { enabled: true, number: '03000000001', title: 'Dev Account' },
  jazzcash: { enabled: true, number: '03000000002', title: 'Dev Account' },
  bank: { enabled: true, bank: 'Dev Bank', title: 'Dev Account', iban: 'PK00DEVB0000000000000000' },
});
const manualSub = (ownerId: string, over: Partial<SubscriptionRecord> = {}): SubscriptionRecord => ({
  ownerId, planKey: 'pro_monthly', status: 'active', trialEndsAt: null, currentPeriodEnd: new Date(T0 + 10 * DAY).toISOString(),
  provider: 'manual', providerLabel: 'JazzCash', providerRef: null, priceSnapshotRs: 2500, discountCode: null, activeClubId: null,
  cancelledAt: null, trialUsed: true, createdAt: new Date(T0 - 30 * DAY).toISOString(), ...over,
});
async function setup(opts: { switchOn?: boolean; settings?: PaymentSettings } = {}) {
  const store = new InMemoryProStore();
  const settings = new InMemoryPaymentStore(opts.switchOn ?? true, opts.settings ?? fakeSettings());
  const deps: PaymentDeps = { store, provider: new StubProvider(), now: () => T0, settings };
  await store.saveSubscription(manualSub('owner-a')); await store.saveSubscription(manualSub('owner-b'));
  return { store, settings, deps };
}
const code = async (job: () => Promise<unknown>) => { try { await job(); return 'ok'; } catch (e) { return e instanceof ProError ? `${e.status}:${e.code}` : String(e); } };

test('Pakistani mobile numbers: 03XXXXXXXXX or +923XXXXXXXXX only, stored as 03XXXXXXXXX', () => {
  assert.equal(normalizePkMobile('03000000001'), '03000000001');
  assert.equal(normalizePkMobile('+92 300 0000001'), '03000000001');
  assert.equal(normalizePkMobile('0300-0000001'), '03000000001');
  for (const bad of ['', '0300000000', '030000000012', '+923000000', '+913000000001', '04000000001', '0300000000a', null, 3000000001]) assert.equal(normalizePkMobile(bad), null, String(bad));
  assert.equal(waDigits('03000000009'), '923000000009');
  assert.equal(waDigits('+923000000009'), '923000000009');
  assert.equal(waDigits('nope'), null);
  assert.equal(groupMobile('03000000001'), '0300 0000001');
});

test('IBAN: starts with PK, 24 characters, spaces ignored', () => {
  assert.equal(normalizeIban('PK00DEVB0000000000000000'), 'PK00DEVB0000000000000000');
  assert.equal(normalizeIban('pk00 devb 0000 0000 0000 0000'), 'PK00DEVB0000000000000000');
  for (const bad of ['', 'PK00DEVB000000000000000', 'PK00DEVB00000000000000000', 'GB00DEVB0000000000000000', 'PKAADEVB0000000000000000', 'PK00DEVB000000000000000-', null]) assert.equal(normalizeIban(bad), null, String(bad));
  assert.equal(groupAccount('PK00DEVB0000000000000000'), 'PK00 DEVB 0000 0000 0000 0000');
});

test('message template: at most 300 characters and only {amount} {club} {code}', () => {
  assert.equal(templateProblem('Hi, I paid Rs {amount} for {club}. Code {code}.'), null);
  assert.equal(templateProblem('x'.repeat(300)), null);
  assert.match(templateProblem('x'.repeat(301)) ?? '', /300/);
  assert.ok(templateProblem('Hello {name}'));
  assert.ok(templateProblem('Stray { brace'));
  assert.ok(templateProblem('Close } early'));
  assert.ok(templateProblem('{AMOUNT}'));
  assert.ok(templateProblem('   '));
  assert.ok(templateProblem(42));
  assert.equal(fillTemplate('Rs {amount} {club} {code} {amount}', { amount: '2,500', club: 'Dev Club', code: 'CC-4821' }), 'Rs 2,500 Dev Club CC-4821 2,500');
  assert.equal(fillTemplate('{club}', { amount: '1', club: '{code}', code: 'CC-1' }), '{code}', 'a club name cannot inject a placeholder');
});

test('validatePaymentSettings cleans good input and rejects bad input with a reason', () => {
  const ok = validatePaymentSettings({ ...fakeSettings(), whatsappNumber: '+92 300 0000009', bank: { ...fakeSettings().bank, iban: 'pk00 devb 0000 0000 0000 0000' } });
  assert.equal(ok.whatsappNumber, '03000000009'); assert.equal(ok.bank.iban, 'PK00DEVB0000000000000000');
  const bad = (change: (s: PaymentSettings) => void) => { const s = fakeSettings(); change(s); return code(async () => validatePaymentSettings(s)); };
  return Promise.all([
    bad(s => { s.easypaisa.number = '12345'; }),
    bad(s => { s.jazzcash.title = ''; }),
    bad(s => { s.bank.iban = 'PK00'; }),
    bad(s => { s.bank.bank = ''; }),
    bad(s => { s.whatsappNumber = ''; }),
    bad(s => { s.messageTemplate = 'Pay {anything}'; }),
    bad(s => { s.messageTemplate = 'x'.repeat(301); }),
  ]).then(results => {
    for (const r of results) assert.equal(r, '400:INVALID_PAYMENT_SETTINGS');
    // A switched-off method may be left empty, but a half-typed number is still refused.
    const off = fakeSettings(); off.bank = { enabled: false, bank: '', title: '', iban: '' }; off.jazzcash = { enabled: false, number: '', title: '' };
    assert.equal(validatePaymentSettings(off).bank.enabled, false);
    off.jazzcash.number = '0300';
    assert.throws(() => validatePaymentSettings(off), /JazzCash number/);
    assert.equal(validatePaymentSettings({ ...emptyPaymentSettings() }).whatsappNumber, '', 'nothing enabled needs no WhatsApp number');
  });
});

test('audit text carries only the last 4 digits of a number, never the whole number', () => {
  const before = fakeSettings(), after = fakeSettings();
  after.easypaisa.number = '03111222333'; after.bank.iban = 'PK99DEVB1111111111111234'; after.whatsappNumber = '03211234567'; after.jazzcash.enabled = false; after.bank.title = 'New Title';
  const log = JSON.stringify(paymentChanges(before, after));
  assert.match(log, /easypaisa/); assert.match(log, /2333/); assert.match(log, /1234/); assert.match(log, /4567/); assert.match(log, /switched off/);
  for (const secret of ['03111222333', '0311122', 'PK99DEVB1111111111111234', 'PK99', '03211234567', '032112']) assert.ok(!log.includes(secret), `the log must not contain ${secret}`);
  assert.deepEqual(paymentChanges(before, fakeSettings()), []);
});

test('payment code: CC- and 4 digits, one per owner, never changes, unique across owners, grows to 5 digits only when needed', async () => {
  const store = new InMemoryPaymentStore();
  const first = await ensurePaymentCode(store, 'owner-a');
  assert.match(first, /^CC-[1-9]\d{3}$/);
  assert.equal(await ensurePaymentCode(store, 'owner-a', () => 0.99), first, 'asking again returns the same code');
  assert.equal(await store.claimCode('owner-a', 'CC-7777'), first, 'an owner who has a code cannot be given another');
  const second = await ensurePaymentCode(store, 'owner-b');
  assert.notEqual(second, first);
  // A random source that always picks the same number: the second owner collides 25 times with the first, then gets a 5-digit code.
  const stuck = new InMemoryPaymentStore();
  assert.equal(await ensurePaymentCode(stuck, 'one', () => 0), 'CC-1000');
  const grown = await ensurePaymentCode(stuck, 'two', () => 0);
  assert.equal(grown, 'CC-10000');
  assert.equal(new Set([...stuck.codes.values()]).size, 2);
});

test('How to pay data: only a manual-billing owner, only their own amount and date, one code each', async () => {
  const { deps, store } = await setup();
  const a = await getPaymentInfo(deps, 'owner-a');
  assert.equal(a.manualPayments, true); assert.equal(a.amountRs, 2500); assert.equal(a.dueDate, new Date(T0 + 10 * DAY).toISOString());
  assert.deepEqual(a.methods.map(m => m.key), ['easypaisa', 'jazzcash', 'bank']);
  assert.equal(a.whatsappNumber, '03000000009'); assert.match(a.code ?? '', /^CC-\d{4}$/);
  assert.equal((await getPaymentInfo(deps, 'owner-a')).code, a.code, 'same owner, same code');
  const b = await getPaymentInfo(deps, 'owner-b');
  assert.notEqual(b.code, a.code, 'a different owner gets a different code');
  // Each owner sees their own price and date: change B's subscription and A's answer does not move.
  await store.saveSubscription(manualSub('owner-b', { priceSnapshotRs: 9999, currentPeriodEnd: new Date(T0 + 99 * DAY).toISOString() }));
  assert.equal((await getPaymentInfo(deps, 'owner-a')).amountRs, 2500);
  assert.equal((await getPaymentInfo(deps, 'owner-b')).amountRs, 9999);
});

test('How to pay refuses other owners: no subscription, Google Play, trial provider and a missing identity all get nothing', async () => {
  const { deps, store } = await setup();
  assert.equal(await code(() => getPaymentInfo(deps, 'stranger')), '409:NOT_MANUAL');
  await store.saveSubscription(manualSub('play-owner', { provider: 'google_play', providerLabel: null }));
  assert.equal(await code(() => getPaymentInfo(deps, 'play-owner')), '409:NOT_MANUAL');
  await store.saveSubscription(manualSub('trial-owner', { provider: 'stub', providerLabel: null }));
  assert.equal(await code(() => getPaymentInfo(deps, 'trial-owner')), '409:NOT_MANUAL');
  assert.equal(await code(() => getPaymentInfo(deps, '')), '401:AUTH_REQUIRED');
  assert.equal(await code(() => getPaymentInfo(deps, undefined as unknown as string)), '401:AUTH_REQUIRED');
  assert.equal((await deps.settings.load()).settings.easypaisa.number, '03000000001', 'nothing above changed the saved details');
});

test('platform switch manualPayments OFF: no methods, no number, no code, nothing to hide behind', async () => {
  const { deps, settings } = await setup({ switchOn: false });
  const info = await getPaymentInfo(deps, 'owner-a');
  assert.deepEqual(info, { manualPayments: false, methods: [], amountRs: 0, dueDate: null, code: null, whatsappNumber: null, messageTemplate: null });
  assert.equal(settings.codes.size, 0, 'no code is created while payments are switched off');
  assert.ok(!JSON.stringify(info).includes('0300000'));
});

test('no enabled method: switch on but nothing complete to pay to', async () => {
  const none = fakeSettings(); none.easypaisa.enabled = false; none.jazzcash.enabled = false; none.bank.enabled = false;
  const { deps, settings } = await setup({ settings: none });
  const info = await getPaymentInfo(deps, 'owner-a');
  assert.equal(info.manualPayments, true); assert.deepEqual(info.methods, []); assert.equal(info.code, null);
  assert.equal(settings.codes.size, 0);
  assert.ok(!JSON.stringify(info).includes('03000000001'), 'a switched-off number is never sent');
  // A switched-on method that is half filled in is not shown either; the complete ones still are.
  const half = fakeSettings(); half.easypaisa.number = ''; half.bank.iban = 'PK00';
  assert.deepEqual(usableMethods(half).map(m => m.key), ['jazzcash']);
  const { deps: halfDeps } = await setup({ settings: half });
  assert.deepEqual((await getPaymentInfo(halfDeps, 'owner-a')).methods.map(m => m.key), ['jazzcash']);
});

test('only enabled methods are returned, in a fixed order, with only their own fields', async () => {
  const s = fakeSettings(); s.jazzcash.enabled = false;
  const { deps } = await setup({ settings: s });
  const info = await getPaymentInfo(deps, 'owner-a');
  assert.deepEqual(info.methods, [
    { key: 'easypaisa', number: '03000000001', title: 'Dev Account' },
    { key: 'bank', bank: 'Dev Bank', title: 'Dev Account', iban: 'PK00DEVB0000000000000000' },
  ]);
  assert.ok(!JSON.stringify(info).includes('03000000002'), 'the switched-off JazzCash number is not sent');
});

test('payments list: only this owner\'s own rows', async () => {
  const { deps, store } = await setup();
  store.paymentRows.set('owner-a', [{ id: 'p1', date: new Date(T0 - 33 * DAY).toISOString(), label: 'JazzCash', amountRs: 2500 }]);
  store.paymentRows.set('owner-b', [{ id: 'p2', date: new Date(T0 - 5 * DAY).toISOString(), label: 'Easypaisa', amountRs: 25000 }]);
  assert.deepEqual((await listOwnerPayments(deps, 'owner-a')).map(p => p.id), ['p1']);
  assert.deepEqual((await listOwnerPayments(deps, 'owner-b')).map(p => p.id), ['p2']);
  assert.deepEqual(await listOwnerPayments(deps, 'nobody'), []);
  assert.equal(await code(() => listOwnerPayments(deps, '')), '401:AUTH_REQUIRED');
});

test('manual billing grace: Pro continues 7 days past the period end, shown as past_due, then pauses', () => {
  const end = T0;
  const sub = manualSub('m', { currentPeriodEnd: new Date(end).toISOString() });
  const at = (now: number, s = sub) => entitlementFor(s, DEFAULT_PLANS, now);
  assert.equal(at(end - 1).pro, true); assert.equal(at(end - 1).status, 'active');
  const late = at(end + 3 * DAY);
  assert.equal(late.pro, true, 'still Pro while late'); assert.equal(late.status, 'past_due'); assert.equal(late.state, 'pro');
  assert.equal(late.periodEnd, new Date(end).toISOString(), 'the due date stays the period end');
  assert.equal(at(end + OFFLINE_GRACE_DAYS * DAY - 1).pro, true);
  const paused = at(end + OFFLINE_GRACE_DAYS * DAY);
  assert.equal(paused.pro, false); assert.equal(paused.state, 'paused');
  // Other billing and states get no grace: Google Play, a free trial, a scheduled cancel.
  assert.equal(at(end + DAY, manualSub('m', { currentPeriodEnd: sub.currentPeriodEnd, provider: 'google_play' })).pro, false);
  assert.equal(at(end + DAY, manualSub('m', { status: 'cancel_scheduled', currentPeriodEnd: sub.currentPeriodEnd })).pro, false);
  assert.equal(at(end + DAY, manualSub('m', { status: 'trialing', trialEndsAt: sub.currentPeriodEnd, currentPeriodEnd: sub.currentPeriodEnd })).pro, false);
});

test('"N days late" and "Pro pauses on" come from the period end', () => {
  const end = T0, e = entitlementFor(manualSub('m', { currentPeriodEnd: new Date(end).toISOString() }), DEFAULT_PLANS, end + 3 * DAY + 5000);
  assert.equal(paymentLateness(e, end - 1), null, 'not due yet');
  assert.deepEqual(paymentLateness(e, end), { daysLate: 0, pausesAt: new Date(end + 7 * DAY).toISOString() });
  assert.deepEqual(paymentLateness(e, end + 3 * DAY + 5000), { daysLate: 3, pausesAt: new Date(end + 7 * DAY).toISOString() });
  assert.equal(paymentLateness({ ...e, provider: 'google_play' }, end + 3 * DAY), null);
  assert.equal(paymentLateness({ ...e, trial: true }, end + 3 * DAY), null);
  assert.equal(paymentLateness({ ...e, cancelScheduled: true }, end + 3 * DAY), null);
  assert.equal(paymentLateness({ ...e, periodEnd: null }, end + 3 * DAY), null);
});
