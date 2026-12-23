import test from 'node:test';
import assert from 'node:assert/strict';
import { errorMessage } from '../src/lib/error-message';

test('errorMessage reads the message of an Error and of Error subclasses', () => {
  assert.equal(errorMessage(new Error('database is down')), 'database is down');
  class RouteError extends Error { constructor(message: string, readonly status: number) { super(message); } }
  assert.equal(errorMessage(new RouteError('not found', 404)), 'not found');
});

test('errorMessage reads the message of a plain object that carries one', () => {
  assert.equal(errorMessage({ message: 'from a library' }), 'from a library');
});

test('errorMessage gives undefined for anything without a text message, so callers can fall back', () => {
  for (const value of [undefined, null, 'boom', 42, {}, { message: 7 }, []]) assert.equal(errorMessage(value), undefined);
  assert.equal(errorMessage(new Error('')) || 'Internal server error.', 'Internal server error.');
});
