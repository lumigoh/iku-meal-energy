// M1: scripts/lint-userscript.mjs catches planted values (F5) and passes the real repo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { lint } from '../scripts/lint-userscript.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SCRIPT = 'iku-meal-energy.user.js';

// A temporary copy of everything the lint reads, with `plant` appended to the script.
function lintCopy(t, plant = '') {
  const dir = mkdtempSync(join(tmpdir(), 'ikue-lint-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const path of [SCRIPT, 'package.json', 'LICENSE', 'test']) cpSync(join(ROOT, path), join(dir, path), { recursive: true });
  if (plant) appendFileSync(join(dir, SCRIPT), `\n${plant}\n`);
  return lint({ root: dir });
}

test('lint passes the real script', () => {
  assert.deepEqual(lint(), { ok: true, rules: 9 });
});

test('lint passes an unchanged copy', (t) => {
  assert.equal(lintCopy(t).ok, true);
});

test('lint fails a copy with a fixture kJ figure planted (2410)', (t) => {
  const result = lintCopy(t, 'const planted = 2410;');
  assert.equal(result.ok, false);
  assert.equal(result.rule, 'F5 fixture values');
  assert.match(result.message, /2410/);
});

test('lint fails a copy with a fixture kJ figure planted in en-AU form (2,410)', (t) => {
  const result = lintCopy(t, "const planted = '2,410';");
  assert.equal(result.rule, 'F5 fixture values');
});

test('lint fails a copy with a fixture handle planted', (t) => {
  const result = lintCopy(t, "const planted = 'bonsoy-1l';");
  assert.equal(result.ok, false);
  assert.equal(result.rule, 'F5 fixture values');
  assert.match(result.message, /bonsoy-1l/);
});

test('lint does not flag a number that only appears as part of a decimal', (t) => {
  assert.equal(lintCopy(t, 'const ratio = 4.184;').ok, true);
});
