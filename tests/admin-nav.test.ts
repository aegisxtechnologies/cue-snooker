import assert from 'node:assert/strict';
import test from 'node:test';
import { isActiveNav, isConsolePath } from '../src/core/admin-nav';

test('rebuilt pages use the dark console and every other admin page keeps its own styling', () => {
  for (const path of ['/admin', '/admin/clubs', '/admin/revenue', '/admin/plans', '/admin/clubs/3f2a-club-id']) assert.equal(isConsolePath(path), true, path);
  for (const path of ['/admin/clubs/manage', '/admin/clubs/id/extra', '/admin/whatsapp', '/admin/onboard', '/administrator']) assert.equal(isConsolePath(path), false, path);
});

test('the Clubs link is current on the list and on a club, and the account tools link is current only on its own page', () => {
  assert.equal(isActiveNav('/admin/clubs', '/admin/clubs'), true);
  assert.equal(isActiveNav('/admin/clubs', '/admin/clubs/abc'), true);
  assert.equal(isActiveNav('/admin/clubs', '/admin/clubs/manage'), false);
  assert.equal(isActiveNav('/admin/clubs/manage', '/admin/clubs/manage'), true);
  assert.equal(isActiveNav('/admin', '/admin/clubs'), false);
  assert.equal(isActiveNav('/admin/whatsapp', '/admin/whatsapp'), true);
});
