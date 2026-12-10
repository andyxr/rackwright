import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadPluginModule, rewriteImports } from '../src/editor/pluginTools.ts';

// Node can't import blob: URLs; data: URLs behave the same here (absolute, importable from one another).
const dataUrl = (code: string) => 'data:text/javascript;base64,' + Buffer.from(code).toString('base64');
const files = (m: Record<string, string>) => async (p: string) => m[p] ?? null;

test('relative imports are rewritten; bare and absolute ones are not', () => {
  const src = "import { a } from './a.mjs';\nimport b from \"../b.mjs\";\nexport { c } from './c.mjs';\nimport fs from 'node:fs';\nconst d = import('./d.mjs');";
  const out = rewriteImports(src, s => 'X' + s);
  assert.match(out, /from 'X\.\/a\.mjs'/);
  assert.match(out, /from "X\.\.\/b\.mjs"/);
  assert.match(out, /from 'X\.\/c\.mjs'/);
  assert.match(out, /from 'node:fs'/);
  assert.match(out, /import\('X\.\/d\.mjs'\)/);
});

test('a plugin module loads with the modules it imports', async () => {
  const read = files({
    'tools/core/lint.mjs': "import { twice } from '../shared.mjs';\nexport const lint = s => twice(s.length);",
    'tools/shared.mjs': 'export const twice = n => n * 2;',
  });
  const m = await loadPluginModule<{ lint(s: string): number }>(read, 'tools/core/lint.mjs', dataUrl);
  assert.equal(m?.lint('abc'), 6);
});

test('a missing module is undefined; a missing import is an error', async () => {
  assert.equal(await loadPluginModule(files({}), 'tools/core/x.mjs', dataUrl), undefined);
  const read = files({ 'tools/core/x.mjs': "import './gone.mjs';" });
  await assert.rejects(loadPluginModule(read, 'tools/core/x.mjs', dataUrl), /gone\.mjs, which is missing/);
});
