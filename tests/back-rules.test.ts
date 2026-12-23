import { test } from 'node:test';
import assert from 'node:assert/strict';
import { backAction, type BackState } from '../apps/mobile/src/back-rules';

const board: BackState = { guideOpen: false, dialogOpen: false, hasBackArrow: false, locked: false, screenPath: '/tables' };

test('Back on the Tables board leaves the app', () => {
  assert.equal(backAction(board), 'exit');
});

test('Back from another main tab goes to Tables first, then the next Back leaves', () => {
  for (const screenPath of ['/log', '/reports', '/settings', '/dashboard']) assert.equal(backAction({ ...board, screenPath }), 'go-tables', screenPath);
});

test('a sub-screen with its own back arrow goes back the way that arrow does, on every tab', () => {
  for (const screenPath of ['/tables', '/log', '/reports', '/settings']) assert.equal(backAction({ ...board, screenPath, hasBackArrow: true }), 'press-arrow', screenPath);
});

test('the first-time tour closes before anything else, even over a sheet or a sub-screen', () => {
  assert.equal(backAction({ ...board, guideOpen: true }), 'close-guide');
  assert.equal(backAction({ ...board, guideOpen: true, dialogOpen: true, hasBackArrow: true, screenPath: '/settings' }), 'close-guide');
});

test('an open sheet closes before the screen behind it goes back', () => {
  assert.equal(backAction({ ...board, dialogOpen: true }), 'close-dialog');
  assert.equal(backAction({ ...board, dialogOpen: true, hasBackArrow: true, screenPath: '/settings' }), 'close-dialog');
});

test('the staff sign-in screen has nothing behind it, so Back leaves the app', () => {
  assert.equal(backAction({ ...board, locked: true, screenPath: '/tables' }), 'exit');
  assert.equal(backAction({ ...board, locked: true, screenPath: '/settings' }), 'exit', 'a locked phone never wanders to Tables');
});

test('a locked phone still lets a sheet or an arrow on that screen do their job', () => {
  assert.equal(backAction({ ...board, locked: true, dialogOpen: true }), 'close-dialog');
  assert.equal(backAction({ ...board, locked: true, hasBackArrow: true }), 'press-arrow');
});
