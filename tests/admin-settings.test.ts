import assert from 'node:assert/strict';
import test from 'node:test';
import { auditSentence, describeSwitch, isSwitchKey, signupsBlock, switchStates, validateSwitchRequest, whenLabel } from '../src/core/admin-settings';
import { ProError } from '../src/core/entitlements';

test('a switch that was never saved has its default: sign-ups open, manual payments off', () => {
  assert.deepEqual(switchStates([]), { proSignups: true, manualPayments: false });
  assert.deepEqual(switchStates([{ key: 'proSignups', enabled: false }, { key: 'manualPayments', enabled: true }, { key: 'other', enabled: true }]), { proSignups: false, manualPayments: true });
});

test('a switch request needs a known key and a real boolean', () => {
  assert.deepEqual(validateSwitchRequest({ key: 'proSignups', enabled: false }), { key: 'proSignups', enabled: false });
  for (const bad of [null, {}, { key: 'maintenance', enabled: true }, { key: 'proSignups', enabled: 'yes' }, { key: 'proSignups' }, 'x', []]) {
    assert.throws(() => validateSwitchRequest(bad), (error: unknown) => error instanceof ProError && error.code === 'INVALID_SWITCH');
  }
  assert.equal(isSwitchKey('manualPayments'), true);
  assert.equal(isSwitchKey('__proto__'), false);
});

test('paused sign-ups stop a new upgrade but never an owner who already has Pro', () => {
  assert.equal(signupsBlock(true, false), null);
  assert.equal(signupsBlock(false, true), null);
  const blocked = signupsBlock(false, false);
  assert.ok(blocked instanceof ProError);
  assert.equal(blocked.status, 503);
  assert.equal(blocked.code, 'SIGNUPS_PAUSED');
});

test('audit rows read as sentences, whatever wrote them', () => {
  assert.equal(describeSwitch('proSignups', false), 'Turned Pro sign-ups open off');
  assert.equal(auditSentence('UPDATE_PLANS', 'Pro monthly: price Rs 2,500 to Rs 3,000'), 'Changed plans: Pro monthly: price Rs 2,500 to Rs 3,000');
  assert.equal(auditSentence('RECORD_PAYMENT', 'Recorded Rs 2,500 (JazzCash) for Crystal Cue Club'), 'Recorded Rs 2,500 (JazzCash) for Crystal Cue Club');
  assert.equal(auditSentence('SOMETHING_NEW', ''), 'something new');
  assert.equal(auditSentence('SOMETHING_NEW', 'Did a thing'), 'Did a thing');
});

test('times show as today, yesterday or the date in Karachi time', () => {
  const now = Date.parse('2026-12-14T10:00:00+05:00');
  assert.equal(whenLabel('2026-12-14T09:15:00+05:00', now), 'Today, 9:15 am');
  assert.equal(whenLabel('2026-12-13T23:59:00+05:00', now), 'Yesterday, 11:59 pm');
  assert.equal(whenLabel('2026-12-12T10:00:00+05:00', now), '12 Dec');
  assert.equal(whenLabel('not a date', now), '');
});
