// M4: loader.createLoader with a hand-resolved fake fetch, linkedom parseHtml, a Map cache,
// a fake clock and a fake sleep. Rows: A5 (reasons), E1, E2, F4 (code), P3, P4, P5.
// Nothing here touches the network: the origin is https://example.test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { parseHTML } from 'linkedom';

const { loader, cache, panel, correct } = createRequire(import.meta.url)('../iku-meal-energy.user.js');

const ORIGIN = 'https://example.test';
const NOT_PRODUCT = 'Not a product page';
const RATE_LIMITED = 'Site is rate-limiting (429)';
const NETWORK = "Product page didn't load (network error)";

const fixture = (name) => readFileSync(new URL(`fixtures/products/${name}.html`, import.meta.url), 'utf8');
const parseHtml = (html) => parseHTML(html).document;
// A minimal product page: the identity marker and no Nutrition Panel.
const page = (handle, main = '') =>
  `<!doctype html><html><head><link rel="canonical" href="${ORIGIN}/products/${handle}"></head><body><main>${main}</main></body></html>`;
const settle = () => new Promise((resolve) => setImmediate(resolve));

// A fake site. Every call to fakeFetch is recorded and stays pending until the test
// answers it, unless `auto(url, n)` is given, which answers at once. `inFlight` counts
// requests sent and not yet answered.
function fakeSite(auto) {
  const calls = [];
  const site = { calls, inFlight: 0, peak: 0 };
  site.fakeFetch = (url) => new Promise((resolve, reject) => {
    const call = { url, resolve, reject, answered: false };
    calls.push(call);
    site.inFlight += 1;
    site.peak = Math.max(site.peak, site.inFlight);
    if (auto) site.answer(call, auto(url, calls.length));
  });
  site.answer = (call, reply) => {
    assert.equal(call.answered, false, 'answered once');
    call.answered = true;
    site.inFlight -= 1;
    if (reply instanceof Error) return call.reject(reply);
    const { status = 200, url = call.url, headers = {}, body = '', text } = reply;
    call.resolve({ status, url, headers: new Headers(headers), text: text ?? (async () => body) });
  };
  site.pending = () => calls.filter((c) => !c.answered);
  return site;
}

function setup(auto, options = {}) {
  const site = fakeSite(auto);
  const storage = new Map();
  const clock = { t: 1_800_000_000_000 };
  const store = cache.create({ storage, now: () => clock.t });
  const slept = [];
  const sleep = async (ms) => void slept.push(ms);
  const { load } = loader.createLoader({ fetch: site.fakeFetch, origin: ORIGIN, parseHtml, cache: store, sleep, ...options });
  return { site, storage, store, clock, slept, load };
}

const handleOf = (url) => new URL(url).pathname.replace('/products/', '');
const servePage = (url) => ({ body: page(handleOf(url)) });

// --- E1, F4: at most 4 in flight, every URL is <origin>/products/<handle> -----------------

test('max in flight is 4 across 93 handles, never 5', async () => {
  const { site, load } = setup();
  const handles = Array.from({ length: 93 }, (_, i) => `product-${i + 1}`);
  const results = handles.map((h) => load(h));
  await settle();
  assert.equal(site.calls.length, 4);

  // Answer in a mixed order: oldest, newest, oldest, …
  for (let turn = 0; site.pending().length > 0; turn += 1) {
    const pending = site.pending();
    const call = turn % 2 === 0 ? pending[0] : pending.at(-1);
    site.answer(call, servePage(call.url));
    await settle();
    assert.ok(site.inFlight <= 4, `in flight ${site.inFlight}`);
  }

  assert.equal(site.peak, 4);
  assert.equal(site.calls.length, 93);
  assert.deepEqual(site.calls.map((c) => c.url).sort(), handles.map((h) => `${ORIGIN}/products/${h}`).sort());
  for (const r of await Promise.all(results)) assert.deepEqual(r, { kind: 'none' });
});

test('a custom limit is respected', async () => {
  const { site, load } = setup(undefined, { limit: 2 });
  for (const h of ['a', 'b', 'c', 'd']) load(h);
  await settle();
  assert.equal(site.calls.length, 2);
});

test('every fetch URL is the injected origin + /products/<handle>', async () => {
  const { site, load } = setup(servePage);
  await load('rich-mushroom-super-spinach-fettuccine');
  await load('a1-b2');
  assert.deepEqual(site.calls.map((c) => c.url), [
    `${ORIGIN}/products/rich-mushroom-super-spinach-fettuccine`,
    `${ORIGIN}/products/a1-b2`,
  ]);
});

test('a handle that is not a plain product handle is refused without a request', async () => {
  const { site, load } = setup(servePage);
  for (const bad of ['', '../account', 'a/b', 'a?b', 'https://other.test/x', '//other.test', 'a b', undefined, 42]) {
    assert.deepEqual(await load(bad), { kind: 'failed', reason: NOT_PRODUCT }, String(bad));
  }
  assert.equal(site.calls.length, 0);
});

// --- E1, E2, P3: cache hits and in-flight dedupe -----------------------------------------

test('a cached handle makes 0 fetches', async () => {
  const { site, store, load } = setup(servePage);
  store.set('x', { kind: 'none' });
  assert.deepEqual(await load('x'), { kind: 'none' });
  assert.equal(site.calls.length, 0);
});

test("load('x') twice while in flight → 1 fetch, same result", async () => {
  const { site, load } = setup();
  const first = load('x');
  const second = load('x');
  await settle();
  assert.equal(site.calls.length, 1);
  site.answer(site.calls[0], servePage(site.calls[0].url));
  const [a, b] = await Promise.all([first, second]);
  assert.equal(a, b);
  assert.deepEqual(a, { kind: 'none' });
});

test('ok, none and unreadable from a real product page are cached, then served without a fetch', async () => {
  const pages = {
    'rich-mushroom-super-spinach-fettuccine': fixture('rich-mushroom-super-spinach-fettuccine'),
    'the-real-food-club-cap': fixture('the-real-food-club-cap'),
    // The synthetic page's canonical link names the Fettuccine, so serve it under that handle.
  };
  const { site, storage, load } = setup((url) => ({ body: pages[handleOf(url)] }));
  const ok = await load('rich-mushroom-super-spinach-fettuccine');
  assert.deepEqual(ok, correct.apply(panel.read(parseHtml(pages['rich-mushroom-super-spinach-fettuccine']))));
  assert.equal(ok.kind, 'ok');
  assert.deepEqual(await load('the-real-food-club-cap'), { kind: 'none' });
  assert.deepEqual([...storage.keys()].sort(), ['kj:rich-mushroom-super-spinach-fettuccine', 'kj:the-real-food-club-cap']);

  const unreadable = setup(() => ({ body: fixture('synthetic-unrecognised-layout') }));
  assert.deepEqual(await unreadable.load('rich-mushroom-super-spinach-fettuccine'), { kind: 'unreadable' });
  assert.deepEqual(unreadable.storage.get('kj:rich-mushroom-super-spinach-fettuccine').result, { kind: 'unreadable' });

  const before = site.calls.length;
  await load('rich-mushroom-super-spinach-fettuccine');
  await load('the-real-food-club-cap');
  assert.equal(site.calls.length, before);
});

test('an entry older than 7 days is fetched again and stored afresh', async () => {
  const { site, store, storage, clock, load } = setup(servePage);
  store.set('x', { kind: 'unreadable' });
  clock.t += 7 * 24 * 60 * 60 * 1000 + 1;
  assert.deepEqual(await load('x'), { kind: 'none' });
  assert.equal(site.calls.length, 1);
  assert.deepEqual(storage.get('kj:x'), { v: cache.CACHE_VERSION, at: clock.t, result: { kind: 'none' } });
});

// --- A5, P5: failures, with reasons, never cached ------------------------------------------

// A failure is kept for the page (a second load('x') makes no request), never stored, and
// tried again on the next visit: a new loader with the same storage fetches it.
async function assertFailure(reply, reason) {
  const { site, storage, store, load } = setup(() => reply);
  assert.deepEqual(await load('x'), { kind: 'failed', reason });
  assert.equal([...storage.keys()].some((k) => k.startsWith('kj:')), false, 'nothing cached');
  const calls = site.calls.length;
  assert.deepEqual(await load('x'), { kind: 'failed', reason });
  assert.equal(site.calls.length, calls, 'not fetched again on this page');
  const nextVisit = loader.createLoader({ fetch: site.fakeFetch, origin: ORIGIN, parseHtml, cache: store, sleep: async () => {} });
  await nextVisit.load('x');
  assert.ok(site.calls.length > calls, 'tried again on the next visit');
}

test('a fetch rejection is a network failure, not cached', async () => {
  await assertFailure(new TypeError('Failed to fetch'), NETWORK);
});

test('a body that fails to download is a network failure, not cached', async () => {
  await assertFailure({ body: '', text: async () => { throw new TypeError('network'); } }, NETWORK);
});

test('a 500 is a failure with the status, not cached', async () => {
  await assertFailure({ status: 500, body: page('x') }, "Product page didn't load (HTTP 500)");
});

test('a 404 is a failure with the status, not cached', async () => {
  await assertFailure({ status: 404, body: page('x') }, "Product page didn't load (HTTP 404)");
});

test('a 200 that landed somewhere else is Not a product page, not cached', async () => {
  await assertFailure({ url: `${ORIGIN}/password`, body: page('x') }, NOT_PRODUCT);
  await assertFailure({ url: `${ORIGIN}/products/y`, body: page('x') }, NOT_PRODUCT);
  await assertFailure({ url: 'https://other.test/products/x', body: page('x') }, NOT_PRODUCT);
  await assertFailure({ url: '', body: page('x') }, NOT_PRODUCT);
});

test('a 200 without the identity marker is Not a product page, not cached', async () => {
  await assertFailure({ body: '<!doctype html><html><head><title>Checking your browser</title></head><body><main>Wait</main></body></html>' }, NOT_PRODUCT);
});

test("a 200 whose canonical link names another product is Not a product page", async () => {
  await assertFailure({ body: page('y') }, NOT_PRODUCT);
});

test('the canonical link may be on another host (eatiku.com.au vs www)', async () => {
  const { load } = setup(() => ({ body: page('x').replace(ORIGIN, 'https://other.example.test') }));
  assert.deepEqual(await load('x'), { kind: 'none' });
});

// --- P4: 429 --------------------------------------------------------------------------------

async function retry(headers) {
  const { site, slept, load } = setup((url, n) => (n === 1 ? { status: 429, headers } : servePage(url)));
  const result = await load('x');
  return { result, slept, fetches: site.calls.length };
}

test('429 with Retry-After: 3 → sleeps 3,000 ms, retries once', async () => {
  assert.deepEqual(await retry({ 'Retry-After': '3' }), { result: { kind: 'none' }, slept: [3000], fetches: 2 });
});

test('Retry-After: 120 → sleeps 10,000 ms', async () => {
  assert.deepEqual((await retry({ 'Retry-After': '120' })).slept, [10000]);
});

test('no Retry-After header → sleeps 2,000 ms', async () => {
  assert.deepEqual((await retry({})).slept, [2000]);
});

test('an unreadable Retry-After → sleeps 2,000 ms', async () => {
  for (const value of ['Wed, 21 Oct 2026 07:28:00 GMT', '1.5', '-3', 'soon']) {
    assert.deepEqual((await retry({ 'Retry-After': value })).slept, [2000], value);
  }
});

test('429 twice → "Site is rate-limiting (429)", not cached, no third fetch', async () => {
  const { site, storage, store, slept, load } = setup((url, n) =>
    n <= 2 ? { status: 429, headers: { 'Retry-After': '1' } } : servePage(url));
  const failure = { kind: 'failed', reason: RATE_LIMITED };
  assert.deepEqual(await load('x'), failure);
  assert.equal(storage.size, 0);
  store.clearCache();
  assert.deepEqual(await load('x'), failure);
  assert.equal(site.calls.length, 2);
  assert.deepEqual(slept, [1000]);
  assert.equal(storage.size, 0);
  const nextVisit = loader.createLoader({ fetch: site.fakeFetch, origin: ORIGIN, parseHtml, cache: store, sleep: async () => {} });
  assert.deepEqual(await nextVisit.load('x'), { kind: 'none' });
  assert.equal(site.calls.length, 3);
  assert.deepEqual(store.get('x'), { kind: 'none' });
});

test('a 429 wait keeps its slot: no other request starts meanwhile', async () => {
  const site = fakeSite();
  let wake;
  const sleep = () => new Promise((resolve) => { wake = resolve; });
  const store = cache.create({ storage: new Map(), now: () => 0 });
  const { load } = loader.createLoader({ fetch: site.fakeFetch, origin: ORIGIN, parseHtml, cache: store, sleep, limit: 1 });
  const a = load('a');
  load('b');
  await settle();
  site.answer(site.calls[0], { status: 429 });
  await settle();
  assert.equal(site.calls.length, 1, 'b waits while a sleeps');
  wake();
  await settle();
  assert.equal(site.calls.length, 2);
  site.answer(site.calls[1], servePage(site.calls[1].url));
  assert.deepEqual(await a, { kind: 'none' });
  await settle();
  assert.equal(site.calls[2].url, `${ORIGIN}/products/b`);
});

// --- storage that throws (review #1) -------------------------------------------------------

function throwingStore(which) {
  const storage = new Map();
  const store = cache.create({ storage, now: () => 0 });
  return {
    get: (h) => { if (which === 'get') throw new Error('storage'); return store.get(h); },
    set: (h, r) => { if (which === 'set') throw new Error('storage'); return store.set(h, r); },
  };
}

test('a cache.set that throws still gives the result, and the handle is not stuck in flight', async () => {
  const site = fakeSite(servePage);
  const { load } = loader.createLoader({ fetch: site.fakeFetch, origin: ORIGIN, parseHtml, cache: throwingStore('set'), sleep: async () => {} });
  assert.deepEqual(await load('x'), { kind: 'none' });
  assert.deepEqual(await load('x'), { kind: 'none' }, 'a later load settles too');
  assert.equal(site.calls.length, 2, 'not saved, so fetched again');
});

test('a cache.get that throws is a miss', async () => {
  const site = fakeSite(servePage);
  const { load } = loader.createLoader({ fetch: site.fakeFetch, origin: ORIGIN, parseHtml, cache: throwingStore('get'), sleep: async () => {} });
  assert.deepEqual(await load('x'), { kind: 'none' });
  assert.equal(site.calls.length, 1);
});
