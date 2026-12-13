// M5: cards.create({load}).process(card) on the rendered card fixture (test/fixtures/cards).
// Rows: A1, A3 (DOM), A5 (DOM), B4 (title), B5 (no controls), D1 (CI part), P6 (second pass).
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
  // The Site Badge is still there (M7 moves it), after the pill.
  assert.equal(pill.nextSibling.textContent, 'Best Seller');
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
