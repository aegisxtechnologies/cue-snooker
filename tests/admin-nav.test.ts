import assert from 'node:assert/strict';
import test from 'node:test';
import { isActiveNav, isClubPage, isConsolePath } from '../src/core/admin-nav';

test('every console page, including the account tools, is a known console page and unknown paths are not', () => {
  for (const path of ['/admin', '/admin/clubs', '/admin/revenue', '/admin/plans', '/admin/clubs/3f2a-club-id', '/admin/clubs/manage', '/admin/whatsapp', '/admin/onboard', '/admin/audit', '/admin/devices', '/admin/analytics']) assert.equal(isConsolePath(path), true, path);
  for (const path of ['/admin/clubs/id/extra', '/admin/nothing', '/administrator']) assert.equal(isConsolePath(path), false, path);
});

test('manage is the account tools page, never a club id', () => {
  assert.equal(isClubPage('/admin/clubs/abc'), true);
  assert.equal(isClubPage('/admin/clubs/abc/view'), true);
  assert.equal(isClubPage('/admin/clubs/manage'), false);
  assert.equal(isClubPage('/admin/clubs/manage/view'), false);
});

test('the Clubs link is current on the list and on a club, and the account tools link is current only on its own page', () => {
  assert.equal(isActiveNav('/admin/clubs', '/admin/clubs'), true);
  assert.equal(isActiveNav('/admin/clubs', '/admin/clubs/abc'), true);
  assert.equal(isActiveNav('/admin/clubs', '/admin/clubs/manage'), false);
  assert.equal(isActiveNav('/admin/clubs/manage', '/admin/clubs/manage'), true);
  assert.equal(isActiveNav('/admin', '/admin/clubs'), false);
  assert.equal(isActiveNav('/admin/whatsapp', '/admin/whatsapp'), true);
});
