import assert from 'node:assert/strict';
import test from 'node:test';
import { isCrossSiteWrite } from '../src/core/same-site';

const base = { method: 'POST', origin: null, fetchSite: null, host: 'club.example.com', hasAuthorization: false };

test('a write from another site is refused, a write from this site is not', () => {
  assert.equal(isCrossSiteWrite({ ...base, origin: 'https://evil.example' }), true);
  assert.equal(isCrossSiteWrite({ ...base, fetchSite: 'cross-site' }), true);
  assert.equal(isCrossSiteWrite({ ...base, origin: 'https://club.example.com', fetchSite: 'same-origin' }), false);
  assert.equal(isCrossSiteWrite({ ...base, origin: 'https://club.example.com.evil.example' }), true);
  assert.equal(isCrossSiteWrite({ ...base, origin: 'null' }), true);
});

test('reads, the phone app, the cron jobs and non-browser callers pass', () => {
  assert.equal(isCrossSiteWrite({ ...base, method: 'GET', origin: 'https://evil.example' }), false);
  assert.equal(isCrossSiteWrite({ ...base, origin: 'https://localhost', hasAuthorization: true }), false);
  assert.equal(isCrossSiteWrite(base), false);
  assert.equal(isCrossSiteWrite({ ...base, method: 'DELETE', fetchSite: 'cross-site' }), true);
});
