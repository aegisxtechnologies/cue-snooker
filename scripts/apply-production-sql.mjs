// Applies the additive CueCloud SQL files to the database in DATABASE_URL / DIRECT_URL, in order.
// It is a dry run unless you pass --apply AND --confirm-host=<the host it prints>, so a wrong connection string cannot be applied by accident.
//   node scripts/apply-production-sql.mjs
//   node scripts/apply-production-sql.mjs --apply --confirm-host=db.example.supabase.co
// Take a database backup first. The files only add (CREATE ... IF NOT EXISTS, ADD COLUMN IF NOT EXISTS) and can be re-run.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

const FILES = ['prisma/device-sync.sql', 'prisma/pro.sql', 'prisma/pro-console.sql'];
const url = process.env.DIRECT_URL || process.env.DATABASE_URL;
if (!url) { console.error('Set DIRECT_URL (or DATABASE_URL) to the database to change.'); process.exit(1); }
let host;
try { host = new URL(url).hostname; } catch { console.error('The connection string is not a valid URL.'); process.exit(1); }
for (const file of FILES) if (!existsSync(resolve(file))) { console.error('Missing ' + file + '. Run this from the repository root.'); process.exit(1); }

const apply = process.argv.includes('--apply');
const confirmed = process.argv.find(arg => arg.startsWith('--confirm-host='))?.slice('--confirm-host='.length);
console.log('Database host: ' + host);
console.log('Files, in order:\n  ' + FILES.join('\n  '));
if (!apply) { console.log('\nDry run. Nothing was changed. To apply: add --apply --confirm-host=' + host); process.exit(0); }
if (confirmed !== host) { console.error('\nRefusing: --confirm-host must equal ' + host + '.'); process.exit(1); }

for (const file of FILES) {
  console.log('\nApplying ' + file + ' ...');
  const run = spawnSync('pnpm', ['exec', 'prisma', 'db', 'execute', '--file', file, '--schema', 'prisma/schema.prisma'], { stdio: 'inherit', shell: true, env: process.env });
  if (run.status !== 0) { console.error('Stopped: ' + file + ' failed. Earlier files were applied; fix the problem and re-run (the files are re-runnable).'); process.exit(run.status ?? 1); }
}
console.log('\nDone. Now check RLS on the new tables in the dashboard (see docs/DEPLOYMENT.md).');
