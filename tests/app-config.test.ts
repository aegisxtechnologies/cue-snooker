import assert from 'node:assert/strict';
import test from 'node:test';
import { needsUpdate } from '../apps/mobile/src/app-config';

test('an app older than the allowed version must update; equal, newer or unknown versions never lock the app', () => {
  assert.equal(needsUpdate('1.3.0', '1.3.2'), true);
  assert.equal(needsUpdate('0.1.0', '1.0.0'), true);
  assert.equal(needsUpdate('1.3.2', '1.3.2'), false);
  assert.equal(needsUpdate('1.10.0', '1.9.9'), false);
  assert.equal(needsUpdate('1.0.0', null), false);
  assert.equal(needsUpdate('1.0.0', ''), false);
  assert.equal(needsUpdate('', '1.3.2'), false, 'An app with no readable version is never locked out');
  assert.equal(needsUpdate('1.0.0', 'garbage'), false, 'A bad floor from the server never locks anyone out');
});
