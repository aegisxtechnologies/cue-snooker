import assert from 'node:assert/strict';
import test from 'node:test';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, resolve, sep } from 'node:path';
import ts from 'typescript';

const root = resolve(import.meta.dirname, '..');
const core = resolve(root, 'src/core');
const mobile = resolve(root, 'apps/mobile/src');
const allowedPackages = new Set(['react', 'react/jsx-runtime', 'react-dom/client', '@capacitor/core']);

function files(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const path = resolve(directory, entry.name);
    return entry.isDirectory() ? files(path) : /\.tsx?$/.test(path) ? [path] : [];
  });
}

test('mobile and shared core cannot import server code or escape their boundaries', () => {
  for (const path of [...files(core), ...files(mobile)]) {
    const shared = path.startsWith(core + sep);
    const source = ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, true);
    const check = (node: ts.Node): void => {
      if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
        const specifier = node.moduleSpecifier;
        if (specifier && ts.isStringLiteral(specifier)) validate(specifier.text);
      }
      if (ts.isCallExpression(node) && (node.expression.kind === ts.SyntaxKind.ImportKeyword || node.expression.getText(source) === 'require')) {
        assert.fail(`Dynamic imports require boundary review: ${path}`);
      }
      ts.forEachChild(node, check);
    };
    const validate = (specifier: string): void => {
      if (specifier.startsWith('.')) {
        const target = resolve(dirname(path), specifier);
        assert.ok(target.startsWith(core + sep) || (!shared && target.startsWith(mobile + sep)), `Import escapes boundary: ${path}`);
      } else {
        assert.ok(!shared && allowedPackages.has(specifier), `Disallowed package in ${path}: ${specifier}`);
      }
    };
    check(source);
  }
});
