// P1: the script starts only inside a userscript manager, and Node only ever gets the exports.
// M5: main wires the sections to browser globals (E3 menu, F4 fetch origin, A1 cards only).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { parseHTML, DOMParser } from 'linkedom';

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

// Every global main reads, stubbed in one place: GM_* over a Map, location, fetch, DOMParser,
// setTimeout and MutationObserver, and a linkedom document of the card fixture. The fake
// fetch serves product fixtures where they exist and a page with no panel otherwise.
const ORIGIN = 'https://example.test';
const fixture = (path) => readFileSync(new URL(`fixtures/${path}`, import.meta.url), 'utf8');
const PRODUCT_PAGES = Object.fromEntries(['rich-mushroom-super-spinach-fettuccine', 'calming-chickpea-korma-to-share',
  'cacao-cocoa-sago-cup-6-pack', 'maple-kick-snack-mix', 'bonsoy-1l', 'the-real-food-club-cap']
  .map((h) => [h, fixture(`products/${h}.html`)]));
const noPanel = (handle) =>
  `<!doctype html><html><head><link rel="canonical" href="${ORIGIN}/products/${handle}"></head><body><main></main></body></html>`;

function browserStubs() {
  const { document } = parseHTML(fixture('cards/byop.html'));
  const storage = new Map([['other-setting', 1]]);
  const calls = { menu: [], fetch: [], setTimeout: [], observers: [] };
  const globals = {
    GM_info: { script: { name: 'IKU Meal Energy' }, scriptHandler: 'stub' },
    GM_getValue: (key, fallback) => (storage.has(key) ? storage.get(key) : fallback),
    GM_setValue: (key, value) => void storage.set(key, value),
    GM_deleteValue: (key) => void storage.delete(key),
    GM_listValues: () => [...storage.keys()],
    GM_registerMenuCommand: (...args) => void calls.menu.push(args),
    document,
    location: { origin: ORIGIN, href: `${ORIGIN}/collections/build-your-own-pack` },
    fetch: async (url) => {
      calls.fetch.push(url);
      const handle = new URL(url).pathname.replace('/products/', '');
      const body = PRODUCT_PAGES[handle] ?? noPanel(handle);
      return { status: 200, url, headers: new Headers(), text: async () => body };
    },
    DOMParser,
    setTimeout: (fn, ms) => (calls.setTimeout.push(ms), setTimeout(fn, 0)),
    MutationObserver: class {
      constructor(callback) { this.callback = callback; this.observed = []; calls.observers.push(this); }
      observe(target, options) { this.observed.push({ target, options }); }
      disconnect() {}
    },
    URL,
  };
  return { globals, document, storage, calls };
}

async function settle(done) {
  for (let i = 0; i < 100 && !done(); i += 1) await new Promise((resolve) => setImmediate(resolve));
}

test('inside a userscript manager the file runs main and leaves module.exports untouched', async () => {
  const { globals, document } = browserStubs();
  const exports = Object.freeze({ sentinel: true });
  const module = { exports };
  const context = vm.createContext({ ...globals, module });

  assert.doesNotThrow(() => vm.runInContext(readFileSync(SCRIPT, 'utf8'), context, { filename: 'iku-meal-energy.user.js' }));
  assert.equal(module.exports, exports, 'module.exports is the same object');
  assert.deepEqual(Object.keys(module.exports), ['sentinel'], 'module.exports has no new keys');
  await settle(() => false);
  assert.ok(document.querySelector('.ikue-pill'), 'main ran');
});

test('main registers "Clear kJ cache", fetches each card once from location.origin, and adds pills', async () => {
  const { globals, document, storage, calls } = browserStubs();
  vm.runInContext(readFileSync(SCRIPT, 'utf8'), vm.createContext({ ...globals }), { filename: 'iku-meal-energy.user.js' });

  const handles = [...new Set([...document.querySelectorAll('.byp-card [data-handle]')].map((a) => a.getAttribute('data-handle')))];
  await settle(() => document.querySelectorAll('.ikue-pill').length === 10 && !document.querySelector('.ikue-pill:not([title])'));

  assert.equal(calls.menu.length, 1);
  assert.equal(calls.menu[0][0], 'Clear kJ cache');
  assert.equal(typeof calls.menu[0][1], 'function');

  assert.deepEqual([...calls.fetch].sort(), handles.map((h) => `${ORIGIN}/products/${h}`).sort(), 'one fetch per product');
  assert.equal(document.querySelectorAll('#ikue-style').length, 1);
  const pillText = (h) => document.querySelector(`.byp-card:has([data-handle="${h}"]) .ikue-pill`)?.textContent;
  assert.equal(pillText('rich-mushroom-super-spinach-fettuccine'), '2,410 kJ · 400 g');
  assert.equal(pillText('the-real-food-club-cap'), undefined);
  assert.ok(document.querySelector('.product-card--list .ikue-pill') === null, 'no pill on the search row');

  assert.ok(handles.every((h) => storage.has(`kj:${h}`)), 'results cached in GM storage');
  calls.menu[0][1]();
  assert.deepEqual([...storage.keys()], ['other-setting'], 'Clear kJ cache removes only kj: keys');
});

test('main attaches one MutationObserver on document.body that gives fresh cards a pill (G9a, G10)', async () => {
  const { globals, document, calls } = browserStubs();
  vm.runInContext(readFileSync(SCRIPT, 'utf8'), vm.createContext({ ...globals }), { filename: 'iku-meal-energy.user.js' });
  await settle(() => document.querySelectorAll('.ikue-pill').length === 10 && !document.querySelector('.ikue-pill:not([title])'));

  assert.equal(calls.observers.length, 1);
  const [observer] = calls.observers;
  assert.equal(observer.observed.length, 1);
  assert.ok(observer.observed[0].target === document.body, 'observes document.body');
  const { attributeFilter, ...options } = observer.observed[0].options;
  assert.deepEqual(options, { childList: true, characterData: true, subtree: true, attributes: true });
  assert.deepEqual([...attributeFilter], ['data-handle']);

  // The site rebuilds a card: an unprocessed copy replaces the processed one.
  const old = [...document.querySelectorAll('.byp-card.product-card')]
    .find((c) => c.querySelector('[data-handle="maple-kick-snack-mix"]') && !c.closest('[data-fixture]'));
  const holder = document.createElement('div');
  holder.innerHTML = parseHTML(fixture('cards/byop.html')).document
    .querySelector('.byp-card.product-card:has([data-handle="maple-kick-snack-mix"])').outerHTML;
  const fresh = holder.firstElementChild;
  assert.ok(fresh.querySelector('.ikue-pill') === null);
  const slot = old.parentNode;
  old.remove();
  slot.appendChild(fresh);
  const fetches = calls.fetch.length;
  observer.callback([{ type: 'childList', target: slot, addedNodes: [fresh], removedNodes: [old] }], observer);
  await settle(() => fresh.querySelector('.ikue-pill[title]'));

  assert.equal(fresh.querySelectorAll('.ikue-pill').length, 1);
  assert.equal(fresh.querySelector('.ikue-pill').firstChild.textContent, '852 kJ · 40 g');
  assert.equal(calls.fetch.length, fetches, 'answered from the cache, no new fetch');
});
