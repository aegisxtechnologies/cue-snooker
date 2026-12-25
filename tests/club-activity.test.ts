import { test } from 'node:test';
import assert from 'node:assert/strict';
import { activityLabel, activitySummary } from '../src/core/club-activity';

test('known audit actions get plain wording, unknown ones are made readable', () => {
  assert.equal(activityLabel('login.succeeded'), 'Signed in');
  assert.equal(activityLabel('device.revoked'), 'Phone signed out');
  assert.equal(activityLabel('conflict.detected'), 'Change held for review');
  assert.equal(activityLabel('some.new-thing'), 'Some new thing');
});

test('the summary shows only known details, worded for a person', () => {
  assert.equal(activitySummary({ reason: 'Table fault', revision: 12 }), 'Reason: Table fault · Server revision: 12');
  assert.equal(activitySummary({ archivedIds: ['a', 'b'], retriedIds: ['c'] }), 'Kept the cloud copy: 2 changes · Kept the phone\'s version: 1 change');
  assert.equal(activitySummary({ before: { role: 'staff', disabled: false }, after: { role: 'manager', disabled: true } }), 'Was: staff, active · Now: manager, disabled');
  assert.equal(activitySummary({ passwordReset: true }), 'Password reset: Yes');
});

test('details that are not on the list, or are not an object, never show', () => {
  assert.equal(activitySummary({ passwordHash: 'x', token: 'y', eventId: 'e1' }), '');
  assert.equal(activitySummary(null), '');
  assert.equal(activitySummary('text'), '');
  assert.equal(activitySummary(['a']), '');
  assert.equal(activitySummary({ reason: 'x'.repeat(500) }).length, 'Reason: '.length + 300);
});
