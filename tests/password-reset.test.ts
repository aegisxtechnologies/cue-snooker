import assert from 'node:assert/strict';
import test from 'node:test';
import { RESET_WRONG_CODE, cleanResetCode, resetEmailProblem, resetRequestMessage, resetSaveMessage, resetVerifyMessage } from '../src/core/password-reset';

test('the code keeps digits only and is capped', () => {
  assert.equal(cleanResetCode(' 123 456 '), '123456');
  assert.equal(cleanResetCode('12-34-56'), '123456');
  assert.equal(cleanResetCode('abc'), '');
  assert.equal(cleanResetCode('1234567890123').length, 10);
});

test('the email must look like an address', () => {
  assert.equal(resetEmailProblem('owner@club.pk'), null);
  assert.equal(resetEmailProblem('  owner@club.pk  '), null);
  assert.ok(resetEmailProblem('owner'));
  assert.ok(resetEmailProblem('a b@club.pk'));
  assert.ok(resetEmailProblem('a@' + 'b'.repeat(260) + '.com'));
});

test('asking for a code never says whether the email has an account', () => {
  assert.match(resetRequestMessage({ code: 'over_email_send_rate_limit' }), /Too many/);
  assert.match(resetRequestMessage({ status: 503 }), /service had a problem/);
  assert.match(resetRequestMessage({ code: 'user_not_found', status: 400 }), /Couldn’t send a code/);
  assert.doesNotMatch(resetRequestMessage({ code: 'user_not_found' }), /account|exist|registered/i);
});

test('a wrong and an expired code get the same words', () => {
  assert.equal(resetVerifyMessage({ code: 'otp_expired', status: 403 }), RESET_WRONG_CODE);
  assert.equal(resetVerifyMessage({ code: 'invalid_credentials', status: 400 }), RESET_WRONG_CODE);
  assert.match(resetVerifyMessage({ code: 'over_request_rate_limit' }), /Too many/);
});

test('saving the new password explains the likely causes', () => {
  assert.match(resetSaveMessage({ code: 'same_password' }), /different/);
  assert.match(resetSaveMessage({ code: 'weak_password' }), /stronger/);
  assert.match(resetSaveMessage({ status: 401 }), /expired/);
  assert.match(resetSaveMessage({ status: 500 }), /service had a problem/);
  assert.match(resetSaveMessage({}), /Start again/);
});
