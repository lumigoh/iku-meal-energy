// M7: cards.moveBadge(card), the ikue-bottom row and the renamed Site Badges (ADR 0003), on the
// rendered card fixture (test/fixtures/cards). Rows: D2 (CI part), P6 (badge part), P7, P9.
// Layout (D3, D5, G7) is checked by hand in a browser: linkedom does no layout.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { parseHTML } from 'linkedom';

const { cards } = createRequire(import.meta.url)('../iku-meal-energy.user.js');

const CARD_HTML = readFileSync(new URL('fixtures/cards/byop.html', import.meta.url), 'utf8');

// Fixture cards by their Site Badge and Diet Label (test/fixtures/README.md).
const BEST_SELLER = 'rich-mushroom-super-spinach-fettuccine'; // Best Seller, Protein Rich
const AIR_FRYER = 'crispy-tofu-katsu-curry'; // Air Fryer, Protein Rich
const AIR_FRYER_SOLO = 'smoky-pinto-enchiladas'; // Air Fryer, no Diet Label
const NEW = 'miso-soba-protein-bowl'; // New, Protein Rich
const NEW_SOLO = 'calming-chickpea-korma-to-share'; // New, no Diet Label
const NO_BADGE = 'shiitake-edamame-tofu-udon-noodles'; // empty badges container

const OK = { kind: 'ok', servingKj: 2410, per100Kj: 602.5, servingSize: 400, unit: 'g', sizePrinted: '400', servings: 1 };

function page() {
  const { document, MutationObserver } = parseHTML(CARD_HTML);
  const card = (handle) => [...document.querySelectorAll(cards.CARD)]
    .find((c) => c.querySelector(`[data-handle="${handle}"]`) && !c.closest('[data-fixture]'));
  return { document, MutationObserver, card };
}

const view = () => cards.create({ load: () => Promise.resolve(OK) });
const rowOf = (card) => card.querySelector('.ikue-bottom');
const kids = (el) => [...el.children].map((c) => c.className);
const siteBadges = (root) => [...root.querySelectorAll('.byp-badge:not(.ikue-pill)')];

// Every record linkedom reports while op runs, of every type.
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

const record = (fields) => ({ type: 'childList', addedNodes: [], removedNodes: [], attributeName: null, ...fields });

// --- D2: rename and move ----------------------------------------------------------------------

test('"Best Seller" → "Top", "Air Fryer" → "Air-fry", "New" unchanged', () => {
  const p = page();
  const expected = { [BEST_SELLER]: 'Top', [AIR_FRYER]: 'Air-fry', [AIR_FRYER_SOLO]: 'Air-fry', [NEW]: 'New', [NEW_SOLO]: 'New' };
  for (const [handle, text] of Object.entries(expected)) {
    const card = p.card(handle);
    const before = card.querySelector('.byp-badge').className;
    cards.moveBadge(card);
    const badges = siteBadges(card);
    assert.equal(badges.length, 1, handle);
    assert.equal(badges[0].textContent, text, handle);
    assert.equal(badges[0].className, before, `${handle}: the site's classes are kept`);
  }
});

test('the badge and Diet Label end up in .ikue-bottom, Diet Label first, at the bottom of the image', () => {
  const p = page();
  for (const handle of [BEST_SELLER, AIR_FRYER, NEW]) {
    const card = p.card(handle);
    const diet = card.querySelector('.byp-card__diet');
    const badge = card.querySelector('.byp-badge');
    cards.moveBadge(card);
    const row = rowOf(card);
    const media = card.querySelector('.byp-card__media');
    assert.equal(row.tagName, 'DIV', handle);
    assert.equal(row.className, 'ikue-bottom', handle);
    assert.ok(row.parentNode === media && media.lastElementChild === row, `${handle}: last in .byp-card__media`);
    assert.ok(row.children[0] === diet && row.children[1] === badge, `${handle}: Diet Label, then badge`);
    assert.equal(row.children.length, 2, handle);
    assert.equal(card.querySelector('.byp-card__badges').children.length, 0, `${handle}: nothing left top-left`);
  }
});

test('ikue-bottom--solo when there is no Diet Label', () => {
  const p = page();
  for (const handle of [AIR_FRYER_SOLO, NEW_SOLO]) {
    const card = p.card(handle);
    cards.moveBadge(card);
    assert.equal(rowOf(card).className, 'ikue-bottom ikue-bottom--solo', handle);
    assert.deepEqual(kids(rowOf(card)), [card.querySelector('.byp-badge').className], handle);
  }
  const both = p.card(BEST_SELLER);
  cards.moveBadge(both);
  assert.ok(!rowOf(both).classList.contains('ikue-bottom--solo'));
});

test('a card with no Site Badge is left as it is: no row, the Diet Label stays where the site put it', async () => {
  const p = page();
  const card = p.card(NO_BADGE);
  const before = card.outerHTML;
  assert.equal(await mutationsDuring(p, () => cards.moveBadge(card)), 0);
  assert.equal(card.outerHTML, before);
  assert.equal(rowOf(card), null);
});

test('process moves the badge too, and every Card in the fixture ends with no Site Badge top-left (G9b)', async () => {
  const p = page();
  const v = view();
  for (const c of p.document.querySelectorAll(cards.CARD)) await v.process(c);
  assert.equal(p.document.querySelectorAll('.byp-card__badges .byp-badge:not(.ikue-pill)').length, 0);
  const moved = siteBadges(p.document).filter((b) => b.closest(cards.CARD)).map((b) => b.textContent.trim());
  assert.ok(moved.length >= 5);
  assert.deepEqual(moved.filter((t) => !['Top', 'Air-fry', 'New'].includes(t)), []);
});

test('the search-result row is untouched', async () => {
  const p = page();
  const row = p.document.querySelector('.product-card--list');
  const before = row.outerHTML;
  const v = view();
  for (const c of p.document.querySelectorAll(cards.CARD)) await v.process(c);
  assert.equal(row.outerHTML, before);
});

test('the heart, the image link, the Diet Label itself and the card body are unchanged (D4)', async () => {
  const p = page();
  const card = p.card(BEST_SELLER);
  const parts = ['.byp-card__wishlist', '.byp-card__image-link', '.byp-card__diet', '.byp-card__body'];
  const before = parts.map((s) => card.querySelector(s).outerHTML);
  await view().process(card);
  assert.deepEqual(parts.map((s) => card.querySelector(s).outerHTML), before);
});

// --- P7: the pill never moves -----------------------------------------------------------------

test('after moveBadge the pill is still in .byp-card__badges, text unchanged, and not in .ikue-bottom', async () => {
  const p = page();
  for (const handle of [BEST_SELLER, AIR_FRYER_SOLO, NO_BADGE]) {
    const card = p.card(handle);
    await view().process(card);
    const pill = card.querySelector('.ikue-pill');
    const text = pill.textContent;
    const title = pill.getAttribute('title');
    cards.moveBadge(card);
    cards.moveBadge(card);
    assert.ok(card.querySelector('.ikue-pill') === pill, handle);
    assert.ok(pill.parentNode.classList.contains('byp-card__badges'), handle);
    assert.ok(pill.parentNode.firstChild === pill, `${handle}: still first, top-left`);
    assert.equal(pill.textContent, text, handle);
    assert.equal(pill.getAttribute('title'), title, handle);
    assert.equal(card.querySelectorAll('.ikue-bottom .ikue-pill').length, 0, handle);
  }
});

test('a pill reading "Best Seller" is never renamed or moved: only .byp-badge:not(.ikue-pill) counts', () => {
  const p = page();
  const card = p.card(NO_BADGE);
  const pill = p.document.createElement('span');
  pill.className = 'byp-badge ikue-pill';
  pill.textContent = 'Best Seller';
  card.querySelector('.byp-card__badges').appendChild(pill);
  cards.moveBadge(card);
  assert.equal(pill.textContent, 'Best Seller');
  assert.equal(rowOf(card), null);
});

// --- P6: a second pass writes nothing ---------------------------------------------------------

test('with a linkedom MutationObserver attached, a second full process(card) records 0 mutations (P6)', async () => {
  const p = page();
  const v = view();
  const all = [...p.document.querySelectorAll(cards.CARD)];
  await Promise.all(all.map((c) => v.process(c)));
  assert.equal(await mutationsDuring(p, () => Promise.all(all.map((c) => v.process(c)))), 0);
  assert.equal(await mutationsDuring(p, () => all.forEach((c) => cards.moveBadge(c))), 0);
});

test('something the site adds to our row stays put, and the next pass still writes nothing', async () => {
  const p = page();
  const card = p.card(BEST_SELLER);
  const v = view();
  await v.process(card);
  const extra = p.document.createElement('span');
  extra.className = 'site-extra';
  rowOf(card).appendChild(extra);
  await v.process(card);
  assert.equal(await mutationsDuring(p, () => v.process(card)), 0);
  assert.deepEqual(kids(rowOf(card)), ['byp-card__diet', 'byp-badge byp-badge--best', 'site-extra']);
});

// --- the site puts things back (G9b, P9) ------------------------------------------------------

test('a "Best Seller" badge re-inserted by the site is moved and renamed again', async () => {
  const p = page();
  const card = p.card(BEST_SELLER);
  const v = view();
  await v.process(card);
  // The site rebuilds the badge: the moved one goes, a fresh one appears top-left.
  rowOf(card).querySelector('.byp-badge').remove();
  const fresh = p.document.createElement('span');
  fresh.className = 'byp-badge byp-badge--best';
  fresh.textContent = 'Best Seller';
  const box = card.querySelector('.byp-card__badges');
  box.appendChild(fresh);
  await v.onMutations([record({ target: box, addedNodes: [fresh] })]);
  assert.equal(fresh.textContent, 'Top');
  assert.ok(fresh.parentNode === rowOf(card));
  assert.deepEqual(kids(rowOf(card)), ['byp-card__diet', 'byp-badge byp-badge--best']);
  assert.equal(siteBadges(card).length, 1);
  assert.ok(card.querySelector('.ikue-pill').parentNode === box, 'the pill stays top-left');
});

test('the same badge put back top-left with its old text is moved and renamed again', async () => {
  const p = page();
  const card = p.card(AIR_FRYER);
  const v = view();
  await v.process(card);
  const badge = rowOf(card).querySelector('.byp-badge');
  const box = card.querySelector('.byp-card__badges');
  box.appendChild(badge);
  badge.textContent = 'Air Fryer';
  await v.onMutations([record({ target: box, addedNodes: [badge] })]);
  assert.equal(badge.textContent, 'Air-fry');
  assert.deepEqual(kids(rowOf(card)), ['byp-card__diet', 'byp-badge byp-badge--new']);
});

test('the Diet Label put back by the site goes first in the row again', async () => {
  const p = page();
  const card = p.card(NEW);
  const v = view();
  await v.process(card);
  const diet = card.querySelector('.byp-card__diet');
  const media = card.querySelector('.byp-card__media');
  media.appendChild(diet);
  assert.equal(rowOf(card).className, 'ikue-bottom');
  await v.onMutations([record({ target: media, addedNodes: [diet] })]);
  assert.deepEqual(kids(rowOf(card)), ['byp-card__diet', 'byp-badge byp-badge--new']);
});

test('the site rewriting the moved badge to "Best Seller" in place → after onMutations it reads "Top" (P9)', async () => {
  const p = page();
  const card = p.card(BEST_SELLER);
  const v = view();
  await v.process(card);
  const badge = rowOf(card).querySelector('.byp-badge');
  const old = badge.firstChild;
  badge.textContent = 'Best Seller';
  // In a browser the record's target is the badge (linkedom reports the observed root instead).
  await v.onMutations([record({ target: badge, addedNodes: [badge.firstChild], removedNodes: [old] })]);
  assert.equal(badge.textContent, 'Top');
  assert.ok(badge.parentNode === rowOf(card));
});

test('the site editing the moved badge\'s text node to "Best Seller" → after onMutations it reads "Top" (P9)', async () => {
  const p = page();
  const card = p.card(BEST_SELLER);
  const v = view();
  await v.process(card);
  const badge = rowOf(card).querySelector('.byp-badge');
  const text = badge.firstChild;
  text.data = 'Best Seller';
  // A characterData record, as a browser reports it (OBSERVE has characterData; linkedom reports none).
  await v.onMutations([record({ type: 'characterData', target: text })]);
  assert.equal(badge.textContent, 'Top');
  assert.ok(badge.firstChild === text, 'the same text node, rewritten');
  assert.ok(cards.OBSERVE.characterData, 'main observes text edits');
});

test('renaming keeps anything else inside the badge, such as an icon', () => {
  const p = page();
  const card = p.card(BEST_SELLER);
  const badge = card.querySelector('.byp-badge');
  const icon = p.document.createElement('svg');
  badge.insertBefore(icon, badge.firstChild);
  badge.lastChild.data = ' Best Seller ';
  cards.moveBadge(card);
  assert.ok(badge.firstChild === icon, 'the icon is still there');
  assert.equal(badge.textContent, ' Top ');
  assert.equal(badge.childNodes.length, 2);
});

test('a card that loses its Site Badge gets its Diet Label back where the site put it, and no row', async () => {
  const p = page();
  const card = p.card(BEST_SELLER);
  const media = card.querySelector('.byp-card__media');
  const diet = card.querySelector('.byp-card__diet');
  const before = media.outerHTML;
  const badge = card.querySelector('.byp-badge');
  const box = badge.parentNode;
  const v = view();
  await v.process(card);
  rowOf(card).querySelector('.byp-badge').remove();
  await v.process(card);
  assert.equal(rowOf(card), null);
  assert.ok(diet.parentNode === media && media.lastElementChild === diet, 'last in .byp-card__media, as before');
  assert.equal(await mutationsDuring(p, () => v.process(card)), 0);
  // Apart from the pill, the badge (gone) and the Diet Label, the card is as the site made it.
  card.querySelector('.ikue-pill').remove();
  box.appendChild(badge);
  badge.textContent = 'Best Seller';
  assert.equal(media.outerHTML, before);
});

test('a row the site has added to keeps the site\'s element when the badge and Diet Label go', async () => {
  const p = page();
  const card = p.card(BEST_SELLER);
  const v = view();
  await v.process(card);
  const row = rowOf(card);
  const extra = p.document.createElement('span');
  extra.className = 'site-extra';
  row.appendChild(extra);
  row.querySelector('.byp-badge').remove();
  await v.process(card);
  assert.ok(rowOf(card) === row, 'the row stays while it holds the site\'s element');
  assert.deepEqual(kids(row), ['site-extra']);
  assert.ok(card.querySelector('.byp-card__diet').parentNode === card.querySelector('.byp-card__media'));
  assert.ok(card.querySelector('.byp-card__diet').nextElementSibling === row, 'back just before the row, where it was');
  assert.equal(await mutationsDuring(p, () => v.process(card)), 0);
});

test('a row left empty by the site is removed; a row that lost its Diet Label becomes solo', async () => {
  const p = page();
  const card = p.card(BEST_SELLER);
  const v = view();
  await v.process(card);
  card.querySelector('.byp-card__diet').remove();
  await v.process(card);
  assert.equal(rowOf(card).className, 'ikue-bottom ikue-bottom--solo');
  rowOf(card).querySelector('.byp-badge').remove();
  await v.process(card);
  assert.equal(rowOf(card), null);
});

test('with a live linkedom observer, moving badges settles: the observer goes quiet', async () => {
  const p = page();
  const v = view();
  let batches = 0;
  const observer = new p.MutationObserver((records) => {
    batches += 1;
    v.onMutations(records);
  });
  observer.observe(p.document.body, cards.OBSERVE);
  for (const c of p.document.querySelectorAll(cards.CARD)) v.process(c);
  const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
  for (let i = 0; i < 5; i += 1) await tick();
  const settled = batches;
  for (let i = 0; i < 20; i += 1) await tick();
  observer.disconnect();
  assert.equal(p.document.querySelectorAll('.byp-card__badges .byp-badge:not(.ikue-pill)').length, 0);
  assert.ok(settled <= 3, `settled after ${settled} batches`);
  assert.equal(batches, settled, 'no more batches once settled');
});

// --- the CSS (layout itself is a Manual row) --------------------------------------------------

test('the style puts the row bottom, wrap-reverse and space-between, solo to the right, and caps the pill', () => {
  const p = page();
  view().ensureStyle(p.document);
  const css = p.document.getElementById('ikue-style').textContent;
  const rule = (selector) => {
    const at = css.indexOf(`${selector} {`);
    assert.ok(at >= 0, `rule for ${selector}`);
    return css.slice(at, css.indexOf('}', at));
  };
  const row = rule('.byp-card__media > .ikue-bottom');
  for (const decl of ['position: absolute', 'bottom: 16px', 'display: flex', 'flex-wrap: wrap-reverse', 'justify-content: space-between', 'gap: 4px;', 'pointer-events: none']) {
    assert.ok(row.includes(decl), decl);
  }
  assert.ok(rule('.byp-card__media > .ikue-bottom--solo').includes('justify-content: flex-end'));
  assert.ok(rule('.ikue-bottom > .byp-card__diet').includes('position: static'));
  assert.ok(rule('.byp-card__badges > .ikue-pill').includes('max-width: 100%'));
  // The solo rule must come after the row rule it overrides (same specificity).
  assert.ok(css.indexOf('.byp-card__media > .ikue-bottom--solo') > css.indexOf('.byp-card__media > .ikue-bottom {'));
});
