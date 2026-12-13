// P1: the script starts only inside a userscript manager, and Node only ever gets the exports.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const SCRIPT = new URL('../iku-meal-energy.user.js', import.meta.url);
const SECTIONS = ['panel', 'correct', 'format', 'cache', 'loader', 'cards'];
const GM_FUNCTIONS = ['GM_getValue', 'GM_setValue', 'GM_deleteValue', 'GM_listValues', 'GM_registerMenuCommand'];

// Recording stubs: calls[name] lists the arguments of every call.
function gmStubs() {
  const calls = Object.fromEntries(GM_FUNCTIONS.map((name) => [name, []]));
  const fns = Object.fromEntries(GM_FUNCTIONS.map((name) => [name, (...args) => void calls[name].push(args)]));
  return { calls, fns };
}

test('require in Node returns the section objects and calls no GM_*', (t) => {
  const { calls, fns } = gmStubs();
  // GM_* exist as globals but GM_info does not, as in Node: the guard must export, not start.
  Object.assign(globalThis, fns);
  t.after(() => {
    for (const name of GM_FUNCTIONS) delete globalThis[name];
  });

  const path = fileURLToPath(SCRIPT);
  delete require.cache[path];
  const exported = require(path);

  assert.deepEqual(Object.keys(exported).sort(), [...SECTIONS].sort());
  for (const name of SECTIONS) assert.equal(typeof exported[name], 'object', `${name} is an object`);
  for (const name of GM_FUNCTIONS) assert.deepEqual(calls[name], [], `${name} not called`);
});

test('inside a userscript manager the file runs main and leaves module.exports untouched', () => {
  const { fns } = gmStubs();
  const exports = Object.freeze({ sentinel: true });
  const module = { exports };
  const context = vm.createContext({
    ...fns,
    GM_info: { script: { name: 'IKU Meal Energy' }, scriptHandler: 'stub' },
    document: { body: {}, querySelectorAll: () => [] },
    module,
  });

  assert.doesNotThrow(() => vm.runInContext(readFileSync(SCRIPT, 'utf8'), context, { filename: 'iku-meal-energy.user.js' }));
  assert.equal(module.exports, exports, 'module.exports is the same object');
  assert.deepEqual(Object.keys(module.exports), ['sentinel'], 'module.exports has no new keys');
});
