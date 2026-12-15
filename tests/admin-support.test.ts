import assert from 'node:assert/strict';
import test from 'node:test';
import { initials, openCount, sortTickets, validateNewRequest, validateOwnerReply, validateOwnerRequest, validateReply, validateStatusChange, viewAsOwnerText } from '../src/core/admin-support';
import { isConsolePath } from '../src/core/admin-nav';
import { ProError } from '../src/core/entitlements';

const refused = (run: () => unknown, code: string) => assert.throws(run, (error: unknown) => error instanceof ProError && error.code === code);

test('a reply needs a known author and a short plain message', () => {
  assert.deepEqual(validateReply({ ticketId: 't1', author: 'admin', body: '  Yes.  Sign in again.  ' }), { ticketId: 't1', author: 'admin', body: 'Yes. Sign in again.' });
  assert.equal(validateReply({ ticketId: 't1', author: 'owner', body: 'Line one\nLine two' }).body, 'Line one\nLine two');
  refused(() => validateReply({ ticketId: 't1', author: 'system', body: 'x' }), 'INVALID_AUTHOR');
  refused(() => validateReply({ ticketId: 't1', author: 'admin', body: '   ' }), 'INVALID_TEXT');
  refused(() => validateReply({ ticketId: 't1', author: 'admin', body: 'x'.repeat(2001) }), 'INVALID_TEXT');
  refused(() => validateReply({ ticketId: 't1', author: 'admin', body: '<img onerror=x>' }), 'INVALID_TEXT');
  refused(() => validateReply({ ticketId: '', author: 'admin', body: 'x' }), 'INVALID_ID');
  refused(() => validateReply(null), 'INVALID_TEXT');
});

test('status changes and new requests are checked', () => {
  assert.deepEqual(validateStatusChange({ ticketId: 't', status: 'resolved' }), { ticketId: 't', status: 'resolved' });
  refused(() => validateStatusChange({ ticketId: 't', status: 'closed' }), 'INVALID_STATUS');
  assert.deepEqual(validateNewRequest({ clubId: 'c', subject: ' Cracked   tablet\n', body: 'Can I use my phone?' }), { clubId: 'c', subject: 'Cracked tablet', body: 'Can I use my phone?' });
  refused(() => validateNewRequest({ clubId: 'c', subject: 'Hi', body: 'x' }), 'INVALID_TEXT');
  refused(() => validateNewRequest({ clubId: '', subject: 'Cracked tablet', body: 'x' }), 'INVALID_ID');
});

test('an owner request needs a subject and a message, and a reply needs one of their own request ids', () => {
  assert.deepEqual(validateOwnerRequest({ subject: '  Cracked   screen ', body: 'Can I use my phone?' }), { subject: 'Cracked screen', body: 'Can I use my phone?' });
  refused(() => validateOwnerRequest({ subject: 'Hi', body: 'x' }), 'INVALID_TEXT');
  refused(() => validateOwnerRequest({ subject: 'A real subject', body: '' }), 'INVALID_TEXT');
  refused(() => validateOwnerRequest({ subject: 'A real subject', body: '<script>' }), 'INVALID_TEXT');
  refused(() => validateOwnerRequest(null), 'INVALID_TEXT');
  assert.deepEqual(validateOwnerReply({ ticketId: 't1', body: 'Thanks' }), { ticketId: 't1', body: 'Thanks' });
  refused(() => validateOwnerReply({ ticketId: '', body: 'Thanks' }), 'INVALID_ID');
  refused(() => validateOwnerReply({ ticketId: 't1', body: 'x'.repeat(2001) }), 'INVALID_TEXT');
});

test('unresolved requests come first, newest activity first', () => {
  const rows = [{ id: 'a', status: 'resolved', lastMessageAt: '2026-12-14' }, { id: 'b', status: 'open', lastMessageAt: '2026-12-01' }, { id: 'c', status: 'in_progress', lastMessageAt: '2026-12-10' }];
  assert.deepEqual(sortTickets(rows).map(r => r.id), ['c', 'b', 'a']);
  assert.equal(openCount(rows), 2);
});

test('small helpers', () => {
  assert.equal(initials('Waqas Ahmed Khan'), 'WA');
  assert.equal(initials(''), '?');
  assert.equal(viewAsOwnerText('Green Felt Club'), 'Viewed Green Felt Club as owner (read-only)');
});

test('the view-as-owner page and the new console pages use the dark console', () => {
  for (const path of ['/admin/clubs/abc/view', '/admin/support', '/admin/health', '/admin/growth', '/admin/map', '/admin/areas']) assert.equal(isConsolePath(path), true, path);
  for (const path of ['/admin/clubs/manage/view', '/admin/clubs/abc/view/x', '/admin/audit']) assert.equal(isConsolePath(path), false, path);
});
