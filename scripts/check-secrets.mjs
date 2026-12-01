// Heuristic only: never prints matched values, lines, or credential-bearing URLs.
import { execFileSync } from 'node:child_process';

const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
const history = process.argv.includes('--history');
const findings = new Set();
const objects = history
  ? git('rev-list', '--objects', '--all').trim().split('\n').map(line => {
      const space = line.indexOf(' ');
      return [line.slice(0, space), line.slice(space + 1)];
    }).filter(([, path]) => path && !path.includes('lock.yaml'))
  : git('ls-files', '-s').trim().split('\n').map(line => [line.split(' ')[1], line.split('\t')[1]]);

for (const [oid, path] of objects) {
  if (!path || git('cat-file', '-t', oid).trim() !== 'blob') continue;
  const content = git('cat-file', '-p', oid);
  const env = /(^|\/)\.env($|\.)/.test(path) && !path.endsWith('.example');
  if (env) findings.add(`${path}: tracked environment file`);
  if (/postgres(?:ql)?:\/\/[^\s:"']+:[^\s@]+@/i.test(content)) findings.add(`${path}: database credential URL`);
  if (/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/.test(content)) findings.add(`${path}: private key`);
  if (/\b(?:gh[pousr]_[A-Za-z0-9]{30,}|sb_secret_[A-Za-z0-9_-]{20,})/.test(content)) findings.add(`${path}: access token`);
  for (const token of content.match(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g) ?? []) {
    try {
      const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString());
      if (payload.role === 'service_role') findings.add(`${path}: Supabase service-role JWT`);
      else if (env) findings.add(`${path}: JWT configuration (role not printed)`);
    } catch { /* Not a decodable JWT. */ }
  }
}
console.log(`${history ? 'History' : 'Index'} scan: ${findings.size} finding categories (values redacted).`);
for (const finding of [...findings].sort()) console.log(finding);
if (findings.size) process.exitCode = 1;
