import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DurableClubRepository } from '../apps/mobile/src/durable-club';
import { emptyState } from '../src/core/club-sync';

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite');
function club() {
  const dir = mkdtempSync(join(tmpdir(), 'cue-club-')), raw = new DatabaseSync(join(dir, 'db.sqlite'));
  const db = { execute: async (s: string) => raw.exec(s), run: async (s: string, v: unknown[] = []) => raw.prepare(s).run(...v), query: async (s: string, v: unknown[] = []) => ({ values: raw.prepare(s).all(...v) }) };
  const values = new Map<string, string>();
  const vault = {
    put: async (id: string, value: string) => { values.set(id, value); },
    get: async (id: string) => { if (!values.has(id)) throw Error('Saved credentials could not be unlocked.'); return values.get(id)!; },
    retain: async (id: string) => { for (const key of Array.from(values.keys())) if (key !== id) values.delete(key); },
  };
  const read = () => JSON.parse(raw.prepare('SELECT value FROM cue_checkpoint WHERE id=1').get().value);
  return { db, vault, values, read, done: () => { raw.close(); rmSync(dir, { recursive: true, force: true }); } };
}

test('a club that was never paired still opens when its saved secret is gone (nothing is lost)', async () => {
  const c = club();
  try {
    await new DurableClubRepository(c.db, undefined, undefined, c.vault).open();
    assert.ok(c.read().secretRef, 'the secret is stored outside the database');
    c.values.clear(); // what another club's cleanup used to do to this club's secret
    const reopened = await new DurableClubRepository(c.db, undefined, undefined, c.vault).open();
    assert.equal(reopened.status().paired, false);
    assert.deepEqual(reopened.read().tables, []);
  } finally { c.done(); }
});

test('a paired club still fails closed when its secret is gone', async () => {
  const c = club();
  try {
    const transport: typeof fetch = async () => Response.json({ state: emptyState(), clubId: 'club', revision: 0, acknowledged: [], staffRequired: false });
    const repo = await new DurableClubRepository(c.db, transport, undefined, c.vault).open();
    await repo.pair('https://dev.example', 'private-device-token');
    c.values.clear();
    await assert.rejects(new DurableClubRepository(c.db, transport, undefined, c.vault).open(), /could not be unlocked/);
  } finally { c.done(); }
});
