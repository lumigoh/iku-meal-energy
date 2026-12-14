// M4: cache.create({storage, now}) with a Map storage and a fake clock. Rows: E2, E3.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { cache } = createRequire(import.meta.url)('../iku-meal-energy.user.js');

const DAY = 24 * 60 * 60 * 1000;
const OK = Object.freeze({ kind: 'ok', servingKj: 1000, servingSize: 100, unit: 'g', sizePrinted: '100', servings: 1 });

function setup() {
  const storage = new Map();
  const clock = { t: 1_800_000_000_000 };
  const c = cache.create({ storage, now: () => clock.t });
  return { storage, clock, c };
}

test('7 days is the agreed lifetime and CACHE_VERSION is a number', () => {
  assert.equal(cache.MAX_AGE_MS, 7 * DAY);
  assert.equal(typeof cache.CACHE_VERSION, 'number');
});

test('set stores one kj:<handle> entry with the version and time', () => {
  const { storage, clock, c } = setup();
  c.set('x', OK);
  assert.deepEqual([...storage], [['kj:x', { v: cache.CACHE_VERSION, at: clock.t, result: OK }]]);
});

test('hit at 7 d − 1 ms, miss at 7 d + 1 ms', () => {
  const { clock, c } = setup();
  c.set('x', OK);
  const stored = clock.t;
  clock.t = stored + 7 * DAY - 1;
  assert.deepEqual(c.get('x'), OK);
  clock.t = stored + 7 * DAY + 1;
  assert.equal(c.get('x'), undefined);
});

test('ok, none and unreadable results are all stored and read back', () => {
  const { c } = setup();
  for (const [handle, result] of [['a', OK], ['b', { kind: 'none' }], ['c', { kind: 'unreadable' }]]) {
    c.set(handle, result);
    assert.deepEqual(c.get(handle), result);
  }
});

test('fresh version-1 entries with potentially wrong serving units are ignored', () => {
  const { storage, clock, c } = setup();
  storage.set('kj:drink', { v: 1, at: clock.t, result: OK });
  assert.equal(c.get('drink'), undefined);
});

test('a CACHE_VERSION mismatch is a miss', () => {
  const { storage, clock, c } = setup();
  for (const v of [cache.CACHE_VERSION - 1, cache.CACHE_VERSION + 1, undefined]) {
    storage.set('kj:x', { v, at: clock.t, result: OK });
    assert.equal(c.get('x'), undefined, `v ${v}`);
  }
});

test('missing, malformed and future-dated entries are misses', () => {
  const { storage, clock, c } = setup();
  assert.equal(c.get('x'), undefined);
  for (const bad of [null, 'text', 42, { v: cache.CACHE_VERSION, at: clock.t }, { v: cache.CACHE_VERSION, result: OK },
    { v: cache.CACHE_VERSION, at: clock.t + 1, result: OK }]) {
    storage.set('kj:x', bad);
    assert.equal(c.get('x'), undefined, JSON.stringify(bad));
  }
});

test('clearCache removes every kj: key and leaves other keys alone', () => {
  const { storage, c } = setup();
  for (const h of ['a', 'b', 'c']) c.set(h, OK);
  storage.set('settings', { on: true });
  storage.set('kjx:a', 1);
  storage.set('KJ:a', 2);
  storage.set('x-kj:a', 3);
  c.clearCache();
  assert.deepEqual([...storage.keys()].sort(), ['KJ:a', 'kjx:a', 'settings', 'x-kj:a']);
  assert.equal(c.get('a'), undefined);
});

test('the storage adapter needs only get, set, delete and keys', () => {
  const calls = [];
  const map = new Map();
  const storage = {
    get: (k) => (calls.push('get'), map.get(k)),
    set: (k, v) => (calls.push('set'), map.set(k, v)),
    delete: (k) => (calls.push('delete'), map.delete(k)),
    keys: () => (calls.push('keys'), [...map.keys()]),
  };
  const c = cache.create({ storage, now: () => 0 });
  c.set('x', OK);
  assert.deepEqual(c.get('x'), OK);
  c.clearCache();
  assert.deepEqual(calls, ['set', 'get', 'keys', 'delete']);
});
