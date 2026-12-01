import assert from 'node:assert/strict';
import test from 'node:test';
import { timerSnapshot, formatTimer } from '../src/core/timer';
import { MemorySessionRepository } from '../src/core/session-repository';

const start = '2026-12-01T10:00:00.000Z';
const epoch = Date.parse(start);

test('timer catches up after a background suspension and crosses overtime', () => {
  assert.deepEqual(timerSnapshot(start, 420, epoch + 419_999), { elapsed: 419, remaining: 1, isOvertime: false });
  assert.deepEqual(timerSnapshot(start, 420, epoch + 420_000), { elapsed: 420, remaining: 0, isOvertime: true });
  assert.deepEqual(timerSnapshot(start, 420, epoch + 7_200_000), { elapsed: 7200, remaining: -6780, isOvertime: true });
});

test('clock before session start is clamped; invalid inputs are rejected', () => {
  assert.equal(timerSnapshot(start, 600, epoch - 1000).elapsed, 0);
  for (const duration of [0, -1, 1.5, NaN, Infinity]) {
    assert.throws(() => timerSnapshot(start, duration, epoch), RangeError);
  }
  assert.throws(() => timerSnapshot('invalid', 600, epoch), RangeError);
  assert.throws(() => timerSnapshot(start, 600, NaN), RangeError);
});

test('timer formatting supports overtime and hours', () => {
  assert.equal(formatTimer(0), '00:00');
  assert.equal(formatTimer(420), '07:00');
  assert.equal(formatTimer(-3661), '1:01:01');
  assert.throws(() => formatTimer(NaN), RangeError);
});

test('temporary repository enforces one active timer and protects its state', async () => {
  const repository = new MemorySessionRepository();
  const session = { id: 'test-session', startedAt: start, durationSeconds: 420 };
  assert.equal(await repository.getActive(), null);
  await repository.start(session);
  session.durationSeconds = 1;
  const active = (await repository.getActive())!;
  assert.equal(active.durationSeconds, 420);
  active.durationSeconds = 2;
  assert.equal((await repository.getActive())!.durationSeconds, 420);
  await assert.rejects(repository.start(session), /already running/);
  await assert.rejects(repository.stop('other-session'), /not found/);
  assert.ok(await repository.getActive());
  await repository.stop(session.id);
  assert.equal(await repository.getActive(), null);
  assert.equal(new MemorySessionRepository().persistence, 'temporary');
});

test('invalid sessions cannot enter the repository', async () => {
  const repository = new MemorySessionRepository();
  await assert.rejects(repository.start({ id: '', startedAt: start, durationSeconds: 420 }));
  await assert.rejects(repository.start({ id: 'bad', startedAt: 'invalid', durationSeconds: 420 }));
  assert.equal(await repository.getActive(), null);
});
