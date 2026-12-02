import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DemoClubRepository } from '../apps/mobile/src/club-repository';

test('demo session has one active session per table and snapshots do not mutate storage', async () => {
  const repo = new DemoClubRepository();
  const session = await repo.start('1', '6 Ball');
  await assert.rejects(repo.start('1', 'Century'));
  const snapshot = repo.read(); snapshot.tables[0].name = 'Changed';
  assert.equal(repo.read().tables[0].name, 'VIP Table');
  await repo.stop(session.id);
  assert.equal(repo.read().sessions.length, 0);
});
test('logging records snapshotted rates exactly once and rejects invalid counts', async () => {
  const repo = new DemoClubRepository();
  const session = await repo.start('1', 'Full Frame');
  await assert.rejects(repo.log(session.id, NaN));
  await assert.rejects(repo.log(session.id, 1.5));
  const log = await repo.log(session.id, 2);
  assert.equal(log.cashAmount, 600);
  assert.equal(repo.read().sessions.length, 0);
  await assert.rejects(repo.log(session.id, 2));
  assert.equal(repo.read().logs.length, 1);
});
test('demo settings validate values and cannot alter running sessions; fresh instance resets', async () => {
  const repo = new DemoClubRepository();
  const data = repo.read();
  data.tables[0].rates['6 Ball'] = -1;
  await assert.rejects(repo.saveSettings(data.tables, data.durations));
  data.tables[0].rates['6 Ball'] = 200;
  await repo.saveSettings(data.tables, data.durations);
  const session = await repo.start('1', '6 Ball');
  assert.equal(session.rate, 200);
  await assert.rejects(repo.saveSettings([], data.durations));
  assert.equal(new DemoClubRepository().read().tables[0].rates['6 Ball'], 120);
  assert.equal(new DemoClubRepository().read().sessions.length, 0);
});
