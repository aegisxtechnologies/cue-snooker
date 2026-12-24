import { test } from 'node:test';
import assert from 'node:assert/strict';
import { settingsProblem } from '../src/core/settings-check';

const rates = { '6 Ball': 100, '10 Ball': 140, 'Full Frame': 250, Century: 450 };
const durations = { '6 Ball': 420, '10 Ball': 600, 'Full Frame': 1200, Century: 1800 };

test('ordinary settings can be saved', () => {
  assert.equal(settingsProblem([{ name: 'Table 1', rates }], durations), null);
  assert.equal(settingsProblem([{ name: 'Free table', rates: { ...rates, '6 Ball': 0 } }], durations), null);
  assert.equal(settingsProblem([], { ...durations, Century: 86_400 }), null);
});

test('a bad name, rate or timer is named in plain words before anything is sent', () => {
  assert.match(settingsProblem([{ name: '   ', rates }], durations)!, /name/);
  assert.match(settingsProblem([{ name: 'x'.repeat(61), rates }], durations)!, /1 to 60/);
  for (const bad of [-1, 1.5, NaN, 1_000_001, undefined as unknown as number]) {
    assert.match(settingsProblem([{ name: 'T', rates: { ...rates, '10 Ball': bad } }], durations)!, /10 Ball rate/, String(bad));
  }
  for (const bad of [0, 59, -60, 86_401, NaN]) {
    assert.match(settingsProblem([{ name: 'T', rates }], { ...durations, 'Full Frame': bad })!, /Full Frame time/, String(bad));
  }
});
