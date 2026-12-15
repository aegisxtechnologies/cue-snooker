import assert from 'node:assert/strict';
import test from 'node:test';
import { clientKey, hit, type RateStore } from '../src/core/rate-limit';

test('requests over the limit are refused until the window ends, and each caller counts separately', () => {
  const store: RateStore = new Map();
  const results = [1, 2, 3, 4].map(() => hit(store, 'a', 3, 60_000, 1000));
  assert.deepEqual(results.map(r => r.allowed), [true, true, true, false]);
  assert.equal(results[3].retryAfterSeconds, 60);
  assert.equal(hit(store, 'b', 3, 60_000, 1000).allowed, true);
  assert.equal(hit(store, 'a', 3, 60_000, 30_000).allowed, false);
  assert.equal(hit(store, 'a', 3, 60_000, 61_001).allowed, true, 'A new window starts after the old one ends');
});

test('the caller key comes from the proxy header, and a missing or oversized one falls into a shared bucket', () => {
  const headers = (value: Record<string, string>) => ({ get: (name: string) => value[name] ?? null });
  assert.equal(clientKey(headers({ 'x-forwarded-for': '203.0.113.9, 10.0.0.1' })), '203.0.113.9');
  assert.equal(clientKey(headers({ 'x-real-ip': '198.51.100.2' })), '198.51.100.2');
  assert.equal(clientKey(headers({})), 'unknown');
  assert.equal(clientKey(headers({ 'x-forwarded-for': 'x'.repeat(100) })), 'unknown');
});

test('old windows are cleaned out when the store grows large', () => {
  const store: RateStore = new Map();
  for (let i = 0; i < 5001; i++) hit(store, 'k' + i, 1, 1000, 0);
  hit(store, 'fresh', 1, 1000, 5000);
  assert.ok(store.size < 100);
});
