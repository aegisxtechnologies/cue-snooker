import { test } from 'node:test';
import assert from 'node:assert/strict';
import { guideDue, guideKey, guideSteps, markGuideDone } from '../apps/mobile/src/app-guide';

// Each test uses its own ids: "closed this session" is deliberately remembered for the life of the process.
const memoryStore = () => { const memory = new Map<string, string>(); return { memory, store: { getItem: (k: string) => memory.get(k) ?? null, setItem: (k: string, v: string) => { memory.set(k, v); } } }; };

test('a new owner is shown the guide once, and closing it in any way means never again', () => {
  const { memory, store } = memoryStore();
  const owner = { id: 'owner-1', staff: false, hasHistory: false };
  assert.equal(guideDue(owner, store), true);
  markGuideDone(owner.id, store);
  assert.equal(memory.get(guideKey(owner.id)), '1');
  assert.equal(guideDue(owner, store), false);
  // Still closed after the app restarts (a fresh session only has the saved flag to go on).
  assert.equal(guideDue({ ...owner, id: 'owner-1' }, { getItem: k => memory.get(k) ?? null, setItem: () => {} }), false);
});

test('the flag belongs to one person: closing it for one owner or staff member does not close it for another', () => {
  const { store } = memoryStore();
  markGuideDone('owner-2', store);
  assert.equal(guideDue({ id: 'owner-2', staff: false, hasHistory: false }, store), false);
  assert.equal(guideDue({ id: 'owner-3', staff: false, hasHistory: false }, store), true);
  assert.equal(guideDue({ id: 'staff-3', staff: true, hasHistory: true }, store), true);
});

test('an owner whose club already has games is not greeted with a tour, but a staff member joining that club is', () => {
  const { store } = memoryStore();
  assert.equal(guideDue({ id: 'owner-4', staff: false, hasHistory: true }, store), false);
  assert.equal(guideDue({ id: 'staff-4', staff: true, hasHistory: true }, store), true);
});

test('when the phone cannot read its storage the guide stays away instead of nagging', () => {
  const blocked = { getItem: () => { throw new Error('storage blocked'); }, setItem: () => { throw new Error('storage blocked'); } };
  assert.equal(guideDue({ id: 'owner-5', staff: false, hasHistory: false }, blocked), false);
  assert.equal(guideDue({ id: 'owner-5', staff: false, hasHistory: false }, undefined), false);
  assert.doesNotThrow(() => markGuideDone('owner-5', blocked));
  assert.doesNotThrow(() => markGuideDone('owner-5', undefined));
});

test('if saving the flag fails, closing still sticks for the rest of the session', () => {
  const readOnly = { getItem: () => null, setItem: () => { throw new Error('quota exceeded'); } };
  const owner = { id: 'owner-6', staff: false, hasHistory: false };
  assert.equal(guideDue(owner, readOnly), true);
  markGuideDone(owner.id, readOnly);
  assert.equal(guideDue(owner, readOnly), false);
});

test('nobody signed in means no guide', () => {
  const { store } = memoryStore();
  assert.equal(guideDue({ id: '', staff: false, hasHistory: false }, store), false);
});

test('steps follow the tabs a person can see, and every step is worth showing', () => {
  const all = guideSteps(['/tables', '/log', '/reports', '/settings']);
  assert.deepEqual(all.map(s => s.id), ['tables', 'bill', 'history', 'reports', 'settings']);
  const cashier = guideSteps(['/tables', '/log']);
  assert.deepEqual(cashier.map(s => s.id), ['tables', 'bill', 'history'], 'no steps about tabs that role cannot open');
  for (const step of all) {
    assert.ok(step.title.length > 0 && step.title.length <= 30, step.id);
    assert.ok(step.body.length > 0 && step.body.length <= 140, `${step.id} stays short enough for a phone card`);
    if (step.tab) assert.ok(step.target?.includes(`#${step.tab}"`), `${step.id} highlights its own tab`);
  }
  assert.equal(new Set(all.map(s => s.id)).size, all.length);
});
