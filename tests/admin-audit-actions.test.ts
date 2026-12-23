import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { ACTION_LABEL, actionLabel, AUDIT_ACTIONS } from '../src/core/audit-actions';

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? sources(path) : /\.(ts|tsx)$/.test(name) ? [path] : [];
  });
}

test('every action the server writes to the audit log can be filtered and has a plain label', () => {
  const written = new Set<string>();
  for (const file of sources(join(__dirname, '..', 'src'))) {
    const text = readFileSync(file, 'utf8');
    // auditLog.create({ data: { ..., action: 'NAME' ... } }), including the ones that choose between two names.
    for (const call of text.matchAll(/auditLog\.create\(([\s\S]*?)\n?\s*\}\s*\)\s*;?/g)) {
      for (const name of call[1].matchAll(/'([A-Z][A-Z_]{3,})'/g)) written.add(name[1]);
    }
  }
  assert.ok(written.size >= 15, 'the scan found the audit writes: ' + [...written].join(', '));
  for (const action of written) assert.ok(action in ACTION_LABEL, action + ' is written to the audit log but is not on the Audit log filter');
});

test('price, payment detail and force update changes are on the audit filter', () => {
  for (const action of ['UPDATE_PLANS', 'UPDATE_PAYMENT_DETAILS', 'SET_MIN_VERSION', 'RECORD_PAYMENT', 'UPDATE_DISCOUNT']) assert.ok(AUDIT_ACTIONS.includes(action), action);
});

test('an action the list does not know still reads as words', () => {
  assert.equal(actionLabel('UPDATE_PLANS'), 'Plans and prices');
  assert.equal(actionLabel('SOMETHING_NEW'), 'something new');
});
