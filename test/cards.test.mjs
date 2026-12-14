// M5: cards.create({load}).process(card) on the rendered card fixture (test/fixtures/cards).
// M6: cards.onMutations(records) and the loop rules. Rows: A1, A3 (DOM), A5 (DOM), B4 (title),
// B5 (no controls), D1 (CI part), G9a/G10 (CI part), P6 (second pass, pill).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { parseHTML } from 'linkedom';

const { cards, panel, correct, format } = createRequire(import.meta.url)('../iku-meal-energy.user.js');

const CARD_HTML = readFileSync(new URL('fixtures/cards/byop.html', import.meta.url), 'utf8');
const productResult = (name) => correct.apply(panel.read(
  parseHTML(readFileSync(new URL(`fixtures/products/${name}.html`, import.meta.url), 'utf8')).document));

// Results for every card in the fixture: real ones where a product fixture exists.
const RESULTS = {
  'rich-mushroom-super-spinach-fettuccine': productResult('rich-mushroom-super-spinach-fettuccine'),
  'calming-chickpea-korma-to-share': productResult('calming-chickpea-korma-to-share'),
  'cacao-cocoa-sago-cup-6-pack': productResult('cacao-cocoa-sago-cup-6-pack'),
  'maple-kick-snack-mix': productResult('maple-kick-snack-mix'),
  'bonsoy-1l': productResult('bonsoy-1l'),
  'the-real-food-club-cap': productResult('the-real-food-club-cap'),
  'miso-soba-protein-bowl': { kind: 'unreadable' },
  'shiitake-edamame-tofu-udon-noodles': { kind: 'failed', reason: 'Site is rate-limiting (429)' },
  'crispy-tofu-katsu-curry': { kind: 'ok', servingKj: 1500, per100Kj: 500, servingSize: 300, unit: 'g', sizePrinted: '300', servings: 1 },
  'smoky-pinto-enchiladas': { kind: 'ok', servingKj: 1800, per100Kj: 500, servingSize: 360, unit: 'g', sizePrinted: '360', servings: 2 },
};

function page() {
  const { document, MutationObserver } = parseHTML(CARD_HTML);
  const card = (handle) => [...document.querySelectorAll(cards.CARD)]
    .find((c) => c.querySelector(`[data-handle="${handle}"]`) && !c.closest('[data-fixture]'));
  const synthetic = () => document.querySelector('[data-fixture="synthetic-no-badges-container"] ' + cards.CARD);
  return { document, MutationObserver, card, synthetic };
}

// A load that answers from RESULTS at once, recording the handles asked for.
function instantLoad(results = RESULTS) {
  const asked = [];
  const load = (handle) => (asked.push(handle), Promise.resolve(results[handle]));
  return { load, asked };
}

// A load whose answers the test gives by hand.
function manualLoad() {
  const pending = new Map();
  const load = (handle) => new Promise((resolve) => pending.set(handle, resolve));
  return { load, answer: (handle, state) => pending.get(handle)(state) };
}

async function mutationsDuring({ document, MutationObserver }, op) {
  const records = [];
  const observer = new MutationObserver((list) => records.push(...list));
  observer.observe(document.documentElement, { childList: true, attributes: true, characterData: true, subtree: true });
  await op();
  await new Promise((resolve) => setTimeout(resolve, 0));
  records.push(...observer.takeRecords());
  observer.disconnect();
  return records.length;
}

// Compare DOM nodes with assert.ok(a === b): a failing assert.equal on linkedom nodes prints
// their whole (circular) object graph and can run the machine out of memory.
const pillOf = (card) => card.querySelectorAll('.ikue-pill');
const linesOf = (pill) => [...pill.children].map((c) => c.textContent);

// --- the pill (D1) ------------------------------------------------------------------

test('processing inserts exactly one .ikue-pill into .byp-card__badges, with class byp-badge', async () => {
  const p = page();
  const card = p.card('rich-mushroom-super-spinach-fettuccine');
  await cards.create(instantLoad()).process(card);
  const pills = pillOf(card);
  assert.equal(pills.length, 1);
  const pill = pills[0];
  assert.ok(pill.classList.contains('byp-badge'));
  assert.equal(pill.parentNode.className, 'byp-card__badges');
  assert.ok(pill.parentNode.firstChild === pill, 'first in the container (top-left)');
  const view = format.pill(RESULTS['rich-mushroom-super-spinach-fettuccine']);
  assert.deepEqual(linesOf(pill), [view.line1]);
  assert.equal(pill.textContent, '2,410 kJ · 400 g');
  assert.equal(pill.getAttribute('title'), view.tooltip);
  // The Site Badge has moved to the bottom row (M7), so the pill is alone top-left.
  assert.ok(pill.nextSibling === null);
  assert.equal(card.querySelector('.ikue-bottom .byp-badge').textContent, 'Top');
});

test('two lines for more than one serving, tooltip with the Whole pack line', async () => {
  const p = page();
  const card = p.card('calming-chickpea-korma-to-share');
  await cards.create(instantLoad()).process(card);
  const pill = card.querySelector('.ikue-pill');
  assert.deepEqual(linesOf(pill), ['2,080 kJ · 250 g', 'per serving · 2 servings']);
  assert.equal(pill.getAttribute('title'), 'Per serving: 2,080 kJ · 250 g\nWhole pack: 2 servings = 4,160 kJ · 500 g');
  for (const line of pill.children) assert.equal(line.className, 'ikue-pill__line');
});

// --- a second pass (P6) ---------------------------------------------------------------

test('processing again leaves one pill and makes no DOM mutations', async () => {
  const p = page();
  const card = p.card('calming-chickpea-korma-to-share');
  const view = cards.create(instantLoad());
  await view.process(card);
  const count = await mutationsDuring(p, () => view.process(card));
  assert.equal(count, 0);
  assert.equal(pillOf(card).length, 1);
});

test('a second pass on a card that already shows a result never shows … kJ', async () => {
  const p = page();
  const card = p.card('rich-mushroom-super-spinach-fettuccine');
  await cards.create(instantLoad()).process(card);
  const slow = manualLoad();
  const second = cards.create(slow).process(card);
  assert.equal(card.querySelector('.ikue-pill').textContent, '2,410 kJ · 400 g');
  slow.answer('rich-mushroom-super-spinach-fettuccine', RESULTS['rich-mushroom-super-spinach-fettuccine']);
  await second;
  assert.equal(card.querySelector('.ikue-pill').textContent, '2,410 kJ · 400 g');
});

// --- B4: never counts from titles ---------------------------------------------------------

test('Sago Cup card titled "(6 Pack)" shows no line 2 and no Whole pack line', async () => {
  const p = page();
  const card = p.card('cacao-cocoa-sago-cup-6-pack');
  assert.match(card.querySelector('.byp-card__title').textContent, /\(6 Pack\)/);
  await cards.create(instantLoad()).process(card);
  const pill = card.querySelector('.ikue-pill');
  assert.equal(pill.children.length, 1);
  assert.equal(pill.textContent, '1,025 kJ · 215 g');
  assert.doesNotMatch(pill.getAttribute('title'), /Whole pack/);
});

// --- a card with no badges container -------------------------------------------------------

test('a card with no Site Badge and no .byp-card__badges gets one pill top-left, in a created container', async () => {
  const p = page();
  const card = p.synthetic();
  assert.ok(card.querySelector('.byp-card__badges') === null, 'no badges container');
  const view = cards.create(instantLoad());
  await view.process(card);
  const media = card.querySelector('.byp-card__media');
  const box = media.firstElementChild;
  assert.equal(box.className, 'byp-card__badges ikue-badges');
  assert.equal(box.children.length, 1);
  assert.equal(pillOf(card).length, 1);
  assert.equal(box.firstChild.textContent, '483 kJ · 200 mLper serving · 5 servings');
  assert.equal(await mutationsDuring(p, () => view.process(card)), 0, 'no second container');
  assert.equal(card.querySelectorAll('.byp-card__badges').length, 1);
});

// --- A3, A5: none, loading, failures -----------------------------------------------------

test("kind 'none' leaves no pill", async () => {
  const p = page();
  const card = p.card('the-real-food-club-cap');
  await cards.create(instantLoad()).process(card);
  assert.equal(pillOf(card).length, 0);
});

test("kind 'none' on a card with no badges container leaves it as it was", async () => {
  const p = page();
  const card = p.synthetic();
  const before = card.outerHTML;
  await cards.create(instantLoad({ 'bonsoy-1l': { kind: 'none' } })).process(card);
  assert.equal(card.outerHTML, before);
});

test('loading, then ok, updates the same element', async () => {
  const p = page();
  const card = p.card('maple-kick-snack-mix');
  const slow = manualLoad();
  const done = cards.create(slow).process(card);
  const loading = card.querySelector('.ikue-pill');
  assert.equal(loading.textContent, '… kJ');
  assert.equal(loading.hasAttribute('title'), false);
  slow.answer('maple-kick-snack-mix', RESULTS['maple-kick-snack-mix']);
  await done;
  const pill = card.querySelector('.ikue-pill');
  assert.ok(pill === loading, 'same element');
  assert.deepEqual(linesOf(pill), ['852 kJ · 40 g', 'per serving · 3 servings']);
  assert.match(pill.getAttribute('title'), /\nCorrected: panel says 2,852 kJ per serving$/);
});

test('loading, then none, removes the loading pill', async () => {
  const p = page();
  const card = p.card('the-real-food-club-cap');
  const slow = manualLoad();
  const done = cards.create(slow).process(card);
  assert.equal(pillOf(card).length, 1);
  slow.answer('the-real-food-club-cap', { kind: 'none' });
  await done;
  assert.equal(pillOf(card).length, 0);
});

test('unreadable and load failures show ? kJ with the reason', async () => {
  const p = page();
  const view = cards.create(instantLoad());
  const unreadable = p.card('miso-soba-protein-bowl');
  const failed = p.card('shiitake-edamame-tofu-udon-noodles');
  await view.process(unreadable);
  await view.process(failed);
  assert.equal(unreadable.querySelector('.ikue-pill').textContent, '? kJ');
  assert.equal(unreadable.querySelector('.ikue-pill').getAttribute('title'), "Couldn't read the nutrition panel");
  assert.equal(failed.querySelector('.ikue-pill').getAttribute('title'), 'Site is rate-limiting (429)');
});

// --- A1: every Card, and nothing else --------------------------------------------------------

test('every Card gets at most one pill, and the search-result row is untouched', async () => {
  const p = page();
  const row = p.document.querySelector('.product-card--list');
  const rowBefore = row.outerHTML;
  const { load, asked } = instantLoad();
  const view = cards.create({ load });
  const all = [...p.document.querySelectorAll(cards.CARD)];
  assert.equal(all.length, 11);
  assert.equal(all.includes(row), false, 'the row is not a Card');
  await Promise.all(all.map((c) => view.process(c)));
  await view.process(row);
  assert.equal(row.outerHTML, rowBefore);
  assert.equal(p.document.querySelectorAll('.ikue-pill').length, 10, 'all but the cap');
  for (const c of all) assert.ok(pillOf(c).length <= 1);
  assert.equal(asked.length, 11);
});

test('the heart, the image link and the card body are untouched', async () => {
  const p = page();
  const card = p.card('rich-mushroom-super-spinach-fettuccine');
  const parts = ['.byp-card__wishlist', '.byp-card__image-link', '.byp-card__diet', '.byp-card__body'];
  const before = parts.map((s) => card.querySelector(s).outerHTML);
  await cards.create(instantLoad()).process(card);
  assert.deepEqual(parts.map((s) => card.querySelector(s).outerHTML), before);
});

// --- B5: no controls -------------------------------------------------------------------------

test('the pill contains no button or input', async () => {
  const p = page();
  const view = cards.create(instantLoad());
  for (const c of p.document.querySelectorAll(cards.CARD)) await view.process(c);
  for (const pill of p.document.querySelectorAll('.ikue-pill')) {
    assert.ok(pill.querySelector('button, input, select, textarea, a') === null, `no controls in ${pill.textContent}`);
  }
});

// --- the style element ----------------------------------------------------------------------

test('ensureStyle adds one style element, once', async () => {
  const p = page();
  const view = cards.create(instantLoad());
  view.ensureStyle(p.document);
  assert.equal(p.document.querySelectorAll('#ikue-style').length, 1);
  assert.equal(await mutationsDuring(p, () => view.ensureStyle(p.document)), 0);
  assert.equal(p.document.querySelectorAll('#ikue-style').length, 1);
  assert.match(p.document.getElementById('ikue-style').textContent, /\.ikue-pill/);
  // A bare .byp-badge has no background on the live site (the colour is in --new/--best),
  // so the pill needs its own or it is unreadable over the photo.
  assert.match(p.document.getElementById('ikue-style').textContent, /\.ikue-pill\s*\{[^}]*background:\s*#fff/);
  // The site's .byp-card__badges has pointer-events: none; without this the title
  // tooltip never shows on hover (A5, G3, G4).
  assert.match(p.document.getElementById('ikue-style').textContent, /\.ikue-pill\s*\{[^}]*pointer-events:\s*auto/);
});

// --- M6: keeping up with the page (G9a, G10, P6) ----------------------------------------------

// An unprocessed copy of a fixture card, owned by the given document (linkedom has no importNode).
function freshCopy(document, handle) {
  const source = page().card(handle);
  const holder = document.createElement('div');
  holder.innerHTML = source.outerHTML;
  return holder.firstElementChild;
}

// The records linkedom reports while op runs. Quirk (test/linkedom.test.mjs): childList records
// target the observed root, so onMutations has to find Cards from addedNodes as well as targets.
async function recordsDuring({ document, MutationObserver }, op) {
  const records = [];
  const observer = new MutationObserver((list) => records.push(...list));
  observer.observe(document.body, cards.OBSERVE);
  await op();
  await new Promise((resolve) => setTimeout(resolve, 0));
  records.push(...observer.takeRecords());
  observer.disconnect();
  return records;
}

const record = (fields) => ({ type: 'childList', addedNodes: [], removedNodes: [], attributeName: null, ...fields });

test('OBSERVE watches added and removed nodes and text edits and only the data-handle attribute in the subtree', () => {
  assert.deepEqual(cards.OBSERVE, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['data-handle'] });
});

test('processing every Card a second time makes no DOM mutations (P6)', async () => {
  const p = page();
  const view = cards.create(instantLoad());
  const all = [...p.document.querySelectorAll(cards.CARD)];
  await Promise.all(all.map((c) => view.process(c)));
  assert.equal(await mutationsDuring(p, () => Promise.all(all.map((c) => view.process(c)))), 0);
  assert.equal(p.document.querySelectorAll('.ikue-pill').length, 10);
});

test("a card with no panel is processed again without a … kJ flash (no mutations)", async () => {
  const p = page();
  const card = p.card('the-real-food-club-cap');
  const view = cards.create(instantLoad());
  await view.process(card);
  assert.equal(await mutationsDuring(p, () => view.process(card)), 0);
  assert.equal(pillOf(card).length, 0);
});

test('a site that removes the pill gets it back with the result, never … kJ', async () => {
  const p = page();
  const card = p.card('rich-mushroom-super-spinach-fettuccine');
  const slow = manualLoad();
  let answerAtOnce = true;
  const view = cards.create({ load: (h) => (answerAtOnce ? Promise.resolve(RESULTS[h]) : slow.load(h)) });
  await view.process(card);
  answerAtOnce = false;
  const box = card.querySelector('.byp-card__badges');
  const pill = card.querySelector('.ikue-pill');
  pill.remove();
  const done = view.onMutations([record({ target: box, removedNodes: [pill] })]);
  assert.equal(pillOf(card).length, 0, 'no … kJ while the result loads');
  slow.answer('rich-mushroom-super-spinach-fettuccine', RESULTS['rich-mushroom-super-spinach-fettuccine']);
  await done;
  assert.equal(card.querySelector('.ikue-pill').textContent, '2,410 kJ · 400 g');
});

test('a removed card replaced by a fresh copy gets one pill from onMutations', async () => {
  const p = page();
  const { load, asked } = instantLoad();
  const view = cards.create({ load });
  for (const c of p.document.querySelectorAll(cards.CARD)) await view.process(c);
  const old = p.card('calming-chickpea-korma-to-share');
  const slot = old.parentNode;
  const fresh = freshCopy(p.document, 'calming-chickpea-korma-to-share');
  assert.equal(pillOf(fresh).length, 0, 'the copy starts with no pill');

  const records = await recordsDuring(p, () => {
    old.remove();
    slot.appendChild(fresh);
  });
  asked.length = 0;
  await view.onMutations(records);

  assert.deepEqual(asked, ['calming-chickpea-korma-to-share'], 'only the new card is processed');
  assert.equal(pillOf(fresh).length, 1);
  assert.deepEqual(linesOf(fresh.querySelector('.ikue-pill')), ['2,080 kJ · 250 g', 'per serving · 2 servings']);
  assert.equal(p.document.querySelectorAll('.ikue-pill').length, 10, 'one pill per Card, none left behind');
});

test('a list item holding several fresh cards gets a pill on each', async () => {
  const p = page();
  const { load, asked } = instantLoad();
  const view = cards.create({ load });
  const grid = p.card('bonsoy-1l').closest('ul');
  const item = p.document.createElement('li');
  item.appendChild(freshCopy(p.document, 'bonsoy-1l'));
  item.appendChild(freshCopy(p.document, 'maple-kick-snack-mix'));
  const records = await recordsDuring(p, () => grid.appendChild(item));
  await view.onMutations(records);
  assert.deepEqual(asked.sort(), ['bonsoy-1l', 'maple-kick-snack-mix']);
  assert.equal(item.querySelectorAll('.ikue-pill').length, 2);
});

test('the records our own processing makes are ignored, so the observer cannot loop', async () => {
  for (const handle of ['rich-mushroom-super-spinach-fettuccine', 'the-real-food-club-cap']) {
    const p = page();
    const card = handle === 'the-real-food-club-cap' ? p.card(handle) : p.synthetic();
    const view = cards.create(instantLoad({ ...RESULTS, 'bonsoy-1l': RESULTS['bonsoy-1l'] }));
    const records = await recordsDuring(p, () => view.process(card));
    assert.ok(records.length > 0, `${handle}: processing wrote something`);
    const again = instantLoad();
    await cards.create(again).onMutations(records);
    assert.deepEqual(again.asked, [], `${handle}: nothing processed again`);
  }
});

test('records inside the pill and attribute records on .ikue-bottom are ignored', async () => {
  const p = page();
  const card = p.card('maple-kick-snack-mix');
  await cards.create(instantLoad()).process(card);
  const pill = card.querySelector('.ikue-pill');
  const bottom = p.document.createElement('div');
  bottom.className = 'ikue-bottom';
  card.querySelector('.byp-card__media').appendChild(bottom);
  const { load, asked } = instantLoad();
  await cards.create({ load }).onMutations([
    record({ type: 'characterData', target: pill.firstChild.firstChild }),
    record({ type: 'childList', target: pill, addedNodes: [p.document.createElement('span')] }),
    record({ type: 'attributes', target: pill, attributeName: 'title' }),
    record({ type: 'attributes', target: bottom, attributeName: 'class' }),
    record({ type: 'childList', target: card.querySelector('.byp-card__badges'), addedNodes: [pill] }),
  ]);
  assert.deepEqual(asked, []);
});

test('a change elsewhere in a card processes that card once; changes outside cards do nothing', async () => {
  const p = page();
  const card = p.card('rich-mushroom-super-spinach-fettuccine');
  const badge = card.querySelector('.byp-badge');
  const { load, asked } = instantLoad();
  const view = cards.create({ load });
  await view.onMutations([
    record({ type: 'attributes', target: badge, attributeName: 'class' }),
    record({ type: 'childList', target: badge, addedNodes: [p.document.createTextNode('Best Seller')] }),
    record({ type: 'characterData', target: badge.firstChild }),
    record({ type: 'childList', target: p.document.body, addedNodes: [p.document.createElement('form')] }),
  ]);
  assert.deepEqual(asked, ['rich-mushroom-super-spinach-fettuccine']);
  assert.equal(pillOf(card).length, 1);
});

test('a card pointed at another product while loading keeps the old result off it', async () => {
  const p = page();
  const card = p.card('rich-mushroom-super-spinach-fettuccine');
  const slow = manualLoad();
  const done = cards.create(slow).process(card);
  card.querySelector('a.byp-card__image-link').setAttribute('data-handle', 'maple-kick-snack-mix');
  slow.answer('rich-mushroom-super-spinach-fettuccine', RESULTS['rich-mushroom-super-spinach-fettuccine']);
  await done;
  assert.equal(card.querySelector('.ikue-pill').textContent, '… kJ', 'not 2,410 kJ');
});

test('a card that shows a result and is pointed at another product shows … kJ until the new one loads', async () => {
  const p = page();
  const card = p.card('rich-mushroom-super-spinach-fettuccine');
  // Every load of the new product waits for one shared answer.
  let release;
  const later = new Promise((resolve) => { release = resolve; });
  let answerAtOnce = true;
  const view = cards.create({ load: (h) => (answerAtOnce ? Promise.resolve(RESULTS[h]) : later) });
  await view.process(card);
  answerAtOnce = false;
  card.querySelector('a.byp-card__image-link').setAttribute('data-handle', 'maple-kick-snack-mix');
  const done = view.process(card);
  assert.equal(card.querySelector('.ikue-pill').textContent, '… kJ', 'not the old 2,410 kJ');
  let again;
  assert.equal(await mutationsDuring(p, () => { again = view.process(card); }), 0, 'a pass while loading makes no mutations');
  release(RESULTS['maple-kick-snack-mix']);
  await Promise.all([done, again]);
  assert.match(card.querySelector('.ikue-pill').textContent, /^852 kJ/);
});

test('changing only data-handle and switching back ignores a late result and preserves none', async () => {
  const p = page();
  const first = 'the-real-food-club-cap';
  const other = 'maple-kick-snack-mix';
  const card = p.card(first);
  const link = card.querySelector('a.byp-card__image-link');
  const slow = manualLoad();
  const view = cards.create({ load: (h) => h === first ? RESULTS[h] : slow.load(h) });
  await view.process(card);
  const change = (h) => recordsDuring(p, () => link.setAttribute('data-handle', h));
  const pending = view.onMutations(await change(other));
  assert.equal(card.querySelector('.ikue-pill').textContent, '… kJ');
  await view.onMutations(await change(first));
  assert.equal(pillOf(card).length, 0);
  slow.answer(other, RESULTS[other]);
  await pending;
  assert.equal(pillOf(card).length, 0);
  assert.equal(await mutationsDuring(p, () => view.process(card)), 0);
});

test('a clone with an inherited pill hides the old figures until its new handle loads', async () => {
  const p = page();
  const first = 'rich-mushroom-super-spinach-fettuccine';
  const other = 'maple-kick-snack-mix';
  const card = p.card(first);
  const slow = manualLoad();
  const view = cards.create({ load: (h) => h === first ? RESULTS[h] : slow.load(h) });
  await view.process(card);
  const clone = card.cloneNode(true);
  clone.querySelector('a.byp-card__image-link').setAttribute('data-handle', other);
  const pending = view.onMutations(await recordsDuring(p, () => p.document.body.appendChild(clone)));
  assert.equal(clone.querySelector('.ikue-pill').textContent, '… kJ');
  slow.answer(other, RESULTS[other]);
  await pending;
  assert.match(clone.querySelector('.ikue-pill').textContent, /^852 kJ/);
  assert.match(card.querySelector('.ikue-pill').textContent, /^2,410 kJ/);
});

test('with a live linkedom observer, a fresh card gets its pill and the observer goes quiet', async () => {
  const p = page();
  const view = cards.create(instantLoad());
  let batches = 0;
  const observer = new p.MutationObserver((records) => {
    batches += 1;
    view.onMutations(records);
  });
  for (const c of p.document.querySelectorAll(cards.CARD)) await view.process(c);
  observer.observe(p.document.body, cards.OBSERVE);
  const fresh = freshCopy(p.document, 'maple-kick-snack-mix');
  p.card('maple-kick-snack-mix').replaceWith(fresh);
  const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
  for (let i = 0; i < 5; i += 1) await tick();
  const settled = batches;
  for (let i = 0; i < 20; i += 1) await tick();
  observer.disconnect();
  assert.equal(pillOf(fresh).length, 1);
  assert.deepEqual(linesOf(fresh.querySelector('.ikue-pill')), ['852 kJ · 40 g', 'per serving · 3 servings']);
  assert.ok(settled <= 3, `settled after ${settled} batches`);
  assert.equal(batches, settled, 'no more batches once settled');
});
