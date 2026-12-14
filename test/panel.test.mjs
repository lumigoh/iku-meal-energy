// M1: panel.read(doc) on saved product pages (test/fixtures/README.md).
// Rows: A2, A3, A4 (parser), B4 (Sago Cup), P2, P8, G5.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { parseHTML } from 'linkedom';

const { panel } = createRequire(import.meta.url)('../iku-meal-energy.user.js');

const html = (name) => readFileSync(new URL(`fixtures/products/${name}.html`, import.meta.url), 'utf8');
const read = (source) => panel.read(parseHTML(source).document);
const readFixture = (name) => read(html(name));

// --- the four layouts ------------------------------------------------------------

test('layout 1: Fettuccine, Serving Size printed without a unit', () => {
  assert.deepEqual(readFixture('rich-mushroom-super-spinach-fettuccine'), {
    kind: 'ok', layout: 1, servingKj: 2410, per100Kj: 602, servingSize: 400, unit: 'g', sizePrinted: '400', servings: 1, servingCal: 577,
  });
});

test('layout 2: Chunky Pumpkin & Tempeh Pie, with Calories', () => {
  assert.deepEqual(readFixture('chunky-pumpkin-tempeh-pie'), {
    kind: 'ok', layout: 2, servingKj: 3947, per100Kj: 1290, servingSize: 290, unit: 'g', sizePrinted: '290', servings: 1, servingCal: 942,
  });
});

test('layout 3: Bonsoy, mL and 5 servings, no Calories', () => {
  const r = readFixture('bonsoy-1l');
  assert.deepEqual(r, { kind: 'ok', layout: 3, servingKj: 483, per100Kj: 241, servingSize: 200, unit: 'mL', sizePrinted: '200', servings: 5 });
  assert.ok(!('servingCal' in r));
});

test('layout 4: Glow juice, mL, no Calories', () => {
  const r = readFixture('glow-green');
  assert.deepEqual(r, { kind: 'ok', layout: 4, servingKj: 403, per100Kj: 134, servingSize: 300, unit: 'mL', sizePrinted: '300', servings: 1 });
  assert.ok(!('servingCal' in r));
});

// --- servings counts ---------------------------------------------------------------

test('fractional servings: pickled beetroot jar has 12.5 servings', () => {
  const r = readFixture('beetroot-and-red-cabbage-pickled');
  assert.equal(r.kind, 'ok');
  assert.equal(r.servings, 12.5);
  assert.equal(r.servingSize, 40);
});

test('Korma To Share: 2 servings of 250 g', () => {
  const r = readFixture('calming-chickpea-korma-to-share');
  assert.equal(r.kind, 'ok');
  assert.equal(r.layout, 1);
  assert.equal(r.servings, 2);
  assert.equal(r.servingSize, 250);
  assert.equal(r.servingKj, 2080);
});

test('Sago Cup (6 Pack): the panel describes one cup, so 1 serving whatever the title says (B4)', () => {
  const r = readFixture('cacao-cocoa-sago-cup-6-pack');
  assert.equal(r.kind, 'ok');
  assert.equal(r.servings, 1);
});

// --- Panel Errors are read as printed (correction is M2) ---------------------------

test('Maple Kick: read as printed, including the wrong 2,852 kJ', () => {
  assert.deepEqual(readFixture('maple-kick-snack-mix'), {
    kind: 'ok', layout: 1, servingKj: 2852, per100Kj: 2130, servingSize: 40, unit: 'g', sizePrinted: '40', servings: 3, servingCal: 203.6,
  });
});

test('IKU Protein Mix: read as printed, including the wrong 360 g serving', () => {
  assert.deepEqual(readFixture('iku-protein-mix-snacks'), {
    kind: 'ok', layout: 1, servingKj: 892, per100Kj: 2230, servingSize: 360, unit: 'g', sizePrinted: '360', servings: 1, servingCal: 213.2,
  });
});

test('Immunity Shot (Three Pack): read as printed, decimal kJ and the wrong 300 mL serving', () => {
  const r = readFixture('immunity-shot-three-pack');
  assert.deepEqual(r, { kind: 'ok', layout: 4, servingKj: 96.9, per100Kj: 194, servingSize: 300, unit: 'mL', sizePrinted: '300', servings: 1 });
});

// --- none ---------------------------------------------------------------------------

for (const [what, name] of [['merch', 'the-real-food-club-cap'], ['gift card', 'iku-gift-card'], ['curated set', 'real-food-reset']]) {
  test(`no panel: ${what} → none`, () => {
    assert.deepEqual(readFixture(name), { kind: 'none' });
  });
}

test('no figures: Multi Pack Mix Juice has the heading but no kJ → none', () => {
  assert.deepEqual(readFixture('multi-pack-mix-juice'), { kind: 'none' });
});

// --- unreadable (A4, P2, P8) -----------------------------------------------------------

test('unrecognised layout: the panel rows rearranged → unreadable', () => {
  assert.deepEqual(readFixture('synthetic-unrecognised-layout'), { kind: 'unreadable' });
});

test('partial match: an extra kJ figure the layout does not account for → unreadable (P2)', () => {
  assert.deepEqual(readFixture('synthetic-partial-match'), { kind: 'unreadable' });
});

test('out of bounds: 99,999 kJ per serving → unreadable (P2)', () => {
  assert.deepEqual(readFixture('synthetic-out-of-bounds'), { kind: 'unreadable' });
});

test('out of bounds control: the same panel with 9,999 kJ is read, so only the bound rejects it', () => {
  const source = html('synthetic-out-of-bounds');
  assert.equal(source.split('>99,999<').length, 2);
  const r = read(source.replace('>99,999<', '>9,999<'));
  assert.equal(r.kind, 'ok');
  assert.equal(r.servingKj, 9999);
});

test('renamed heading: no "Nutrition information" heading but kJ in <main> → unreadable, not none (P8)', () => {
  assert.deepEqual(readFixture('synthetic-renamed-heading'), { kind: 'unreadable' });
});

test('no size: a layout-2 panel without its Serving Size → unreadable (P2)', () => {
  assert.deepEqual(readFixture('synthetic-no-size'), { kind: 'unreadable' });
});

// --- small synthetic documents for edge rules ------------------------------------------

const page = (panelHtml, { heading = 'Nutrition information: Test', wrapper = 'main' } = {}) =>
  `<!DOCTYPE html><html><head></head><body><${wrapper}><h2>${heading}</h2>${panelHtml}</${wrapper}></body></html>`;
const layout2 = (servings, size, kj, per100) =>
  `<table><tr><td>${servings} Serving</td><td>Per Serving ${size}</td><td>Per 100g</td></tr><tr><td>Energy</td><td>${kj}kJ</td><td>${per100}kJ</td></tr></table>`;

test('a printed decimal size keeps its digits in sizePrinted', () => {
  const r = read(page(layout2(1, '62.5g', 500, 800)));
  assert.equal(r.servingSize, 62.5);
  assert.equal(r.sizePrinted, '62.5');
});

test('figures with thousands separators are read as numbers', () => {
  assert.equal(read(page(layout2(1, '300g', '1,234', 411))).servingKj, 1234);
});

test('bounds: servings 0 or over 100 → unreadable', () => {
  assert.deepEqual(read(page(layout2(0, '300g', 900, 300))), { kind: 'unreadable' });
  assert.deepEqual(read(page(layout2(101, '300g', 900, 300))), { kind: 'unreadable' });
  assert.equal(read(page(layout2(100, '300g', 900, 300))).kind, 'ok');
});

test('bounds: per-100 kJ over 4,000 → unreadable', () => {
  assert.deepEqual(read(page(layout2(1, '300g', 900, 4001))), { kind: 'unreadable' });
});

test('kJ inside a <script> in the panel is ignored', () => {
  const r = read(page(layout2(1, '300g', 900, 300) + '<script>var x = "5 kJ";</script>'));
  assert.equal(r.kind, 'ok');
});

test('a page with no <main> falls back to <body>', () => {
  assert.equal(read(page(layout2(1, '300g', 900, 300), { wrapper: 'div' })).kind, 'ok');
});

test('no heading and no kJ anywhere → none', () => {
  assert.deepEqual(read(page('<p>Just a cap.</p>', { heading: 'About' })), { kind: 'none' });
});

// --- layout 1 with a unitless Serving Size takes the unit of the per-100 column (review #2) ----

const layout1 = (size, per100Unit) =>
  `<table><tr><td>Servings Per Pack 1</td></tr><tr><td>Serving Size ${size}</td></tr>` +
  `<tr><td></td><td>Average Quantities per serving</td><td>Average Quantities per 100 ${per100Unit}</td></tr>` +
  `<tr><td>Energy</td><td>600 kJ</td><td>200 kJ</td></tr></table>`;

test('layout 1: a unitless Serving Size with a per 100 mL column is in mL', () => {
  const r = read(page(layout1('300', 'mL')));
  assert.equal(r.layout, 1);
  assert.equal(r.unit, 'mL');
});

test('layout 1: a unitless Serving Size with a per 100 g column stays in g', () => {
  assert.equal(read(page(layout1('300', 'g'))).unit, 'g');
});

test('layout 1: a printed Serving Size unit wins over the per-100 column', () => {
  assert.equal(read(page(layout1('300g', 'mL'))).unit, 'g');
});
