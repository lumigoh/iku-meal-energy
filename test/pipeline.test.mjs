// M3: saved product pages through panel.read → correct.apply → format.pill (PLAN §4).
// Rows: A4 (text), B1, B2, B3, B4 (Sago Cup), C4, G5 (unrecognised → ? kJ).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { parseHTML } from 'linkedom';

const { panel, correct, format } = createRequire(import.meta.url)('../iku-meal-energy.user.js');

const DOT = ' · ';
const read = (name) =>
  panel.read(parseHTML(readFileSync(new URL(`fixtures/products/${name}.html`, import.meta.url), 'utf8')).document);
const pipeline = (name) => format.pill(correct.apply(read(name)));
const lines = (pill) => pill.tooltip.split('\n');

// --- one serving, more than one, fractional, mL ---------------------------------------

test('Fettuccine: single serving, no line 2, tooltip is the Per serving line alone', () => {
  assert.deepEqual(pipeline('rich-mushroom-super-spinach-fettuccine'), {
    line1: `2,410 kJ${DOT}400 g`,
    tooltip: `Per serving: 2,410 kJ${DOT}400 g`,
  });
});

test('Korma: 2 servings, line 2 and the Whole pack line', () => {
  assert.deepEqual(pipeline('calming-chickpea-korma-to-share'), {
    line1: `2,080 kJ${DOT}250 g`,
    line2: `per serving${DOT}2 servings`,
    tooltip: `Per serving: 2,080 kJ${DOT}250 g\nWhole pack: 2 servings = 4,160 kJ${DOT}500 g`,
  });
});

test('Bonsoy: mL, whole pack 1,000 mL', () => {
  const p = pipeline('bonsoy-1l');
  assert.equal(p.line1, `483 kJ${DOT}200 mL`);
  assert.equal(lines(p)[1], `Whole pack: 5 servings = 2,415 kJ${DOT}1,000 mL`);
});

test('pickled jar: fractional servings print as given', () => {
  const p = pipeline('beetroot-and-red-cabbage-pickled');
  assert.equal(p.line2, `per serving${DOT}12.5 servings`);
  assert.equal(lines(p)[1], `Whole pack: 12.5 servings = 738 kJ${DOT}500 g`);
});

test('Sago Cup (6 Pack): panel says 1 serving, so no line 2 and no Whole pack line', () => {
  assert.deepEqual(pipeline('cacao-cocoa-sago-cup-6-pack'), {
    line1: `1,025 kJ${DOT}215 g`,
    tooltip: `Per serving: 1,025 kJ${DOT}215 g`,
  });
});

// --- Panel Errors: the Corrected line, and the pill shows no marker (C4) ----------------

// The same figures as an uncorrected panel: corrected values, printed size as the rounded
// figure, no correction record.
const uncorrected = (r) => {
  const { correction, ...rest } = r;
  return { ...rest, sizePrinted: rest.sizePrinted ?? String(Math.round(rest.servingSize)) };
};

for (const [name, fixture, lastLine] of [
  ['kJ wrong: Maple Kick', 'maple-kick-snack-mix', 'Corrected: panel says 2,852 kJ per serving'],
  ['size wrong: IKU Protein Mix Snacks', 'iku-protein-mix-snacks', 'Corrected: panel says 360 g per serving'],
  ['size wrong, no calories: Immunity Shot (Three Pack)', 'immunity-shot-three-pack', 'Corrected: panel says 300 mL per serving'],
]) {
  test(`${name}: last tooltip line says what was corrected; lines 1 and 2 have no marker`, () => {
    const corrected = correct.apply(read(fixture));
    const p = format.pill(corrected);
    assert.equal(lines(p).at(-1), lastLine);
    const plain = format.pill(uncorrected(corrected));
    assert.equal(p.line1, plain.line1);
    assert.equal(p.line2, plain.line2);
    assert.deepEqual(lines(p).slice(0, -1), lines(plain));
  });
}

test('Maple Kick: full tooltip', () => {
  const p = pipeline('maple-kick-snack-mix');
  assert.equal(p.line1, `852 kJ${DOT}40 g`);
  assert.equal(p.line2, `per serving${DOT}3 servings`);
  assert.deepEqual(lines(p), [
    `Per serving: 852 kJ${DOT}40 g`,
    `Whole pack: 3 servings = 2,556 kJ${DOT}120 g`,
    'Corrected: panel says 2,852 kJ per serving',
  ]);
});

test('Immunity Shot: worked-out size rounded to 50 mL, kJ to 97', () => {
  assert.deepEqual(pipeline('immunity-shot-three-pack'), {
    line1: `97 kJ${DOT}50 mL`,
    tooltip: `Per serving: 97 kJ${DOT}50 mL\nCorrected: panel says 300 mL per serving`,
  });
});

// --- no pill, and ? kJ ----------------------------------------------------------------

test('no panel: merch and gift card give no pill', () => {
  assert.equal(pipeline('the-real-food-club-cap'), null);
  assert.equal(pipeline('iku-gift-card'), null);
});

test("unrecognised layout → ? kJ, Couldn't read the nutrition panel", () => {
  for (const fixture of ['synthetic-unrecognised-layout', 'synthetic-renamed-heading', 'synthetic-partial-match']) {
    assert.deepEqual(pipeline(fixture), { line1: '? kJ', tooltip: "Couldn't read the nutrition panel" }, fixture);
  }
});
