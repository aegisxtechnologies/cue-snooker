import assert from 'node:assert/strict';
import test from 'node:test';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, resolve, sep } from 'node:path';
import ts from 'typescript';

const root = resolve(import.meta.dirname, '..');
const core = resolve(root, 'src/core');
const mobile = resolve(root, 'apps/mobile/src');
const views = resolve(root, 'src/components/club');
const allowedShared = new Set([
  'src/lib/constants', 'src/components/Badge', 'src/components/Toast',
  'src/components/dashboard/BarChart', 'src/components/dashboard/StatCard',
  'src/app/globals.css',
].map(p => resolve(root, p)));
const allowedPackages = new Set(['react', 'react/jsx-runtime', 'react-dom/client', '@capacitor/core', '@capacitor/app', '@capacitor/network', '@capacitor/share', '@capacitor-community/sqlite', '@tabler/icons-react', 'recharts']);
function files(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const path = resolve(directory, entry.name);
    return entry.isDirectory() ? files(path) : /\.tsx?$/.test(path) ? [path] : [];
  });
}
test('Android UI import graph excludes Next, Prisma, Supabase, website stores and API code', () => {
  const queue = [...files(core), ...files(mobile)];
  const seen = new Set<string>();
  while (queue.length) {
    const path = queue.pop()!;
    if (seen.has(path)) continue;
    seen.add(path);
    const sharedCore = path.startsWith(core + sep);
    const source = ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, true);
    const validate = (specifier: string) => {
      if (specifier.startsWith('.') || specifier.startsWith('@/')) {
        const target = specifier.startsWith('@/') ? resolve(root, 'src', specifier.slice(2)) : resolve(dirname(path), specifier);
        const permitted = target.startsWith(core + sep) || (!sharedCore && (
          target.startsWith(mobile + sep) || target.startsWith(views + sep) || allowedShared.has(target)));
        assert.ok(permitted, `Import escapes boundary: ${path} -> ${specifier}`);
        if (!target.endsWith('.css')) {
          const result = ts.resolveModuleName(target, path, { moduleResolution: ts.ModuleResolutionKind.Bundler }, ts.sys).resolvedModule;
          assert.ok(result, `Unresolved shared import: ${specifier}`);
          queue.push(result.resolvedFileName);
        }
      } else assert.ok(!sharedCore && allowedPackages.has(specifier), `Disallowed package in ${path}: ${specifier}`);
    };
    const check = (node: ts.Node): void => {
      if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) validate(node.moduleSpecifier.text);
      if (ts.isCallExpression(node)) {
        if (node.expression.getText(source) === 'require') assert.fail(`require() requires boundary review: ${path}`);
        if (node.expression.kind === ts.SyntaxKind.ImportKeyword) {
          // Lazy loading (the Pro screens) is allowed, but only with a string literal, so the target is checked exactly like a static import.
          const [argument] = node.arguments;
          if (!argument || !ts.isStringLiteralLike(argument)) assert.fail(`Dynamic import needs a string-literal path: ${path}`);
          validate(argument.text);
        }
      }
      ts.forEachChild(node, check);
    };
    check(source);
  }
});
