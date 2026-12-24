import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GUIDE_STEPS, guideDue, guideKey, markGuideDone } from '../src/core/web-guide';

// Each test uses its own ids: "closed this session" is deliberately remembered for the life of the process.
const memoryStore = () => { const memory = new Map<string, string>(); return { memory, store: { getItem: (k: string) => memory.get(k) ?? null, setItem: (k: string, v: string) => { memory.set(k, v); } } }; };

test('a new owner sees the website guide once, and closing it in any way means never again', () => {
  const { memory, store } = memoryStore();
  const owner = { id: 'web-owner-1', staff: false, hasHistory: false };
  assert.equal(guideDue(owner, store), true);
  markGuideDone(owner.id, store);
  assert.equal(memory.get(guideKey(owner.id)), '1');
  assert.equal(guideDue(owner, store), false);
  // Still closed after the browser restarts (a fresh session only has the saved flag to go on).
  assert.equal(guideDue(owner, { getItem: k => memory.get(k) ?? null, setItem: () => {} }), false);
});

test('the flag belongs to one person', () => {
  const { store } = memoryStore();
  markGuideDone('web-person-a', store);
  assert.equal(guideDue({ id: 'web-person-a', staff: false, hasHistory: false }, store), false);
  assert.equal(guideDue({ id: 'web-person-b', staff: false, hasHistory: false }, store), true);
});

test('an owner with bills already is not greeted with a tour, but a staff member is', () => {
  const { store } = memoryStore();
  assert.equal(guideDue({ id: 'web-owner-2', staff: false, hasHistory: true }, store), false);
  assert.equal(guideDue({ id: 'web-staff-2', staff: true, hasHistory: true }, store), true);
});

test('a browser that cannot save or read the flag never nags', () => {
  const broken = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('full'); } };
  assert.equal(guideDue({ id: 'web-owner-3', staff: false, hasHistory: false }, broken), false);
  assert.equal(guideDue({ id: 'web-owner-3', staff: false, hasHistory: false }, undefined), false);
  markGuideDone('web-owner-4', broken);
  assert.equal(guideDue({ id: 'web-owner-4', staff: false, hasHistory: false }, memoryStore().store), false);
  assert.equal(guideDue({ id: '', staff: false, hasHistory: false }, memoryStore().store), false);
});

test('the guide covers the five places the phone guide does, in the same order', () => {
  assert.deepEqual(GUIDE_STEPS.map(step => step.id), ['tables', 'bill', 'history', 'reports', 'settings']);
  for (const step of GUIDE_STEPS) assert.ok(step.title && step.body);
});
