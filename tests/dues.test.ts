import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyEvent, emptyState, type Event, type Operation, type State } from '../src/core/club-sync';
import { cleanCustomer, customerKey, whatsappDigits } from '../src/core/customer';
import { duesList, knownCustomers, reminderText } from '../src/core/dues';
import { describeChange } from '../src/core/sync-view';

const DEVICE = 'phone-1';
const rates = { '6 Ball': 100, '10 Ball': 140, 'Full Frame': 250, Century: 450 };
let counter = 0, clock = Date.parse('2026-12-20T10:00:00Z');
function run(state: State, operation: Operation, offline = false): State {
  clock += 60_000;
  const event: Event = { id: 'e' + ++counter, deviceId: DEVICE, baseRevision: counter, occurredAt: new Date(clock).toISOString(), offline, operation };
  return applyEvent(state, event, DEVICE);
}
const club = (): State => ({ ...emptyState(), tables: [{ id: 't1', name: 'Table 1', rates: { ...rates }, ownerDeviceId: DEVICE }] });
/** Starts a 6 Ball game and logs it: Rs 100 a game, `paid` paid now. */
function bill(state: State, games: number, paid: number, customer?: unknown) {
  const sessionId = 's' + ++counter, logId = 'l' + counter;
  state = run(state, { kind: 'start', tableId: 't1', sessionId, gameType: '6 Ball' });
  state = run(state, { kind: 'log', sessionId, logId, gamesCount: games, paidAmount: paid, ...(customer ? { customer: customer as { name: string } } : {}) });
  return { state, logId };
}

test('a customer needs a name; the phone is optional, cleaned, and must look like a number', () => {
  assert.deepEqual(cleanCustomer({ name: '  Ali   Raza ', phone: '0300 123-4567' }), { name: 'Ali Raza', phone: '03001234567' });
  assert.deepEqual(cleanCustomer({ name: 'Ali', phone: '' }), { name: 'Ali' });
  assert.deepEqual(cleanCustomer({ name: 'Ali' }), { name: 'Ali' });
  assert.throws(() => cleanCustomer({ name: ' ' }), /name/);
  assert.throws(() => cleanCustomer({ name: 'x'.repeat(61) }), /60 characters/);
  assert.throws(() => cleanCustomer({ name: 'Ali', phone: 'call me' }), /7 to 15 digits/);
  assert.throws(() => cleanCustomer({ name: 'Ali', phone: 12345678 }), /digits/);
  assert.throws(() => cleanCustomer(null), /name/);
});

test('the same person is one key whichever way the number was typed; without one, by name in any case', () => {
  assert.equal(customerKey({ name: 'Ali', phone: '03001234567' }), customerKey({ name: 'ali raza', phone: '+923001234567' }));
  assert.equal(customerKey({ name: 'Ali Raza' }), customerKey({ name: 'ali raza' }));
  assert.notEqual(customerKey({ name: 'Ali' }), customerKey({ name: 'Ali', phone: '03001234567' }));
  assert.equal(whatsappDigits('03001234567'), '923001234567');
  assert.equal(whatsappDigits('+923001234567'), '923001234567');
  assert.equal(whatsappDigits('0512345678'), null, 'a landline cannot be messaged');
  assert.equal(whatsappDigits(undefined), null);
});

test('a bill logged as Pay later keeps a clean customer; a bad one is refused and nothing is saved', () => {
  const { state, logId } = bill(club(), 2, 0, { name: ' Bilal ', phone: '0301-2345678' });
  assert.deepEqual(state.logs.find(l => l.id === logId)!.customer, { name: 'Bilal', phone: '03012345678' });
  const before = club();
  const s = 'sx';
  const started = run(before, { kind: 'start', tableId: 't1', sessionId: s, gameType: '6 Ball' });
  assert.throws(() => run(started, { kind: 'log', sessionId: s, logId: 'lx', gamesCount: 1, paidAmount: 0, customer: { name: '' } }), /name/);
  // An older phone sends no customer at all: still a valid bill.
  const plain = bill(club(), 1, 0);
  assert.equal(plain.state.logs[0].customer, undefined);
});

test('a name can be put on a bill later, changed, and taken off; money is untouched', () => {
  const logged = bill(club(), 3, 100);
  const logId = logged.logId;
  let state = logged.state;
  const money = JSON.stringify(state.ledger ?? []);
  state = run(state, { kind: 'customer', logId, customer: { name: 'Usman' } });
  assert.deepEqual(state.logs[0].customer, { name: 'Usman' });
  state = run(state, { kind: 'customer', logId, customer: { name: 'Usman Ali', phone: '03111111111' } });
  assert.deepEqual(state.logs[0].customer, { name: 'Usman Ali', phone: '03111111111' });
  state = run(state, { kind: 'customer', logId, customer: null });
  assert.equal(state.logs[0].customer, undefined);
  assert.equal(JSON.stringify(state.ledger ?? []), money);
  assert.throws(() => run(state, { kind: 'customer', logId: 'missing', customer: { name: 'Usman' } }), /no longer exists/);
  assert.throws(() => run(state, { kind: 'customer', logId, customer: { name: 'U' } }), /name/);
  // The waiting-changes list on the phone says what it is.
  const event: Event = { id: 'e-x', deviceId: DEVICE, baseRevision: 1, occurredAt: new Date().toISOString(), offline: false, operation: { kind: 'customer', logId, customer: { name: 'Usman' } } };
  assert.equal(describeChange(event, state), 'Usman named on a bill');
});

test('the dues list groups unpaid bills by person, biggest first, and drops a bill once it is collected', () => {
  let s = club();
  const a = bill(s, 3, 0, { name: 'Ali', phone: '03001234567' }); s = a.state;     // Ali owes 300
  const b = bill(s, 2, 50, { name: 'Sara' }); s = b.state;                          // Sara owes 150
  const c = bill(s, 1, 0, { name: 'ALI', phone: '+923001234567' }); s = c.state;   // Ali owes 100 more (same number)
  const d = bill(s, 1, 0); s = d.state;                                             // 100 with no name
  const e = bill(s, 2, 200, { name: 'Paid Pal' }); s = e.state;                     // paid in full: not a due
  let dues = duesList(s);
  assert.deepEqual(dues.people.map(p => [p.name, p.due, p.bills.length]), [['ALI', 400, 2], ['Sara', 150, 1]]);
  assert.equal(dues.people[0].phone, '+923001234567');
  assert.deepEqual(dues.people[0].bills.map(x => x.logId), [a.logId, c.logId], 'oldest bill first');
  assert.equal(dues.unnamed.due, 100);
  assert.equal(dues.total, 650);
  // Ali pays for one bill: it leaves his list, the rest stays.
  s = run(s, { kind: 'finance', logId: a.logId, entryId: 'pay1', action: 'collect', amount: 300 });
  dues = duesList(s);
  assert.deepEqual(dues.people.map(p => [p.name, p.due]), [['Sara', 150], ['ALI', 100]]);
  assert.deepEqual(knownCustomers(s.logs).map(x => x.name), ['Paid Pal', 'ALI', 'Sara']);
  assert.equal(reminderText({ name: 'Sara', due: 150 }, 'Crystal Cue'), 'Hi Sara, this is Crystal Cue. A reminder that Rs 150 is still to be paid. Thank you.');
});
