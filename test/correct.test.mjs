// M2: correct.apply(result) on panel.read results (ADR 0004, PLAN §2 Panel rules).
// Rows: C1, C2, C3, G5 (Panel Error part).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { parseHTML } from 'linkedom';

const { panel, correct } = createRequire(import.meta.url)('../iku-meal-energy.user.js');

const readFixture = (name) =>
  panel.read(parseHTML(readFileSync(new URL(`fixtures/products/${name}.html`, import.meta.url), 'utf8')).document);

const deepFreeze = (o) => {
  for (const v of Object.values(o)) if (v && typeof v === 'object') deepFreeze(v);
  return Object.freeze(o);
};

// A synthetic 'ok' panel: calcKj = 1000 × 100 / 100 = 1000 kJ.
const synthetic = (overrides) => deepFreeze({
  kind: 'ok', layout: 2, servingKj: 1000, per100Kj: 1000, servingSize: 100, unit: 'g', sizePrinted: '100', servings: 1,
  ...overrides,
});

// --- the three Panel Errors on the site (ADR 0004) ----------------------------------

test('kJ wrong: Maple Kick, Calories agree with the calculated kJ only', () => {
  const p = readFixture('maple-kick-snack-mix');
  assert.deepEqual(correct.apply(p), { ...p, servingKj: 852, correction: { field: 'kJ', printed: 2852 } });
});

test('size wrong: IKU Protein Mix Snacks, Calories agree with the printed kJ only', () => {
  const p = readFixture('iku-protein-mix-snacks');
  const { sizePrinted, ...rest } = p;
  assert.equal(sizePrinted, '360');
  assert.deepEqual(correct.apply(p), { ...rest, servingKj: 892, servingSize: 40, correction: { field: 'size', printed: 360 } });
});

test('size wrong, no calories: Immunity Shot (Three Pack)', () => {
  const p = readFixture('immunity-shot-three-pack');
  assert.equal(p.servingCal, undefined);
  const c = correct.apply(p);
  assert.equal(c.kind, 'ok');
  assert.equal(c.unit, 'mL');
  assert.equal(c.servingKj, 96.9);
  assert.ok(Math.abs(c.servingSize - 49.948) < 0.001, String(c.servingSize));
  assert.equal(Math.round(c.servingKj), 97);
  assert.equal(Math.round(c.servingSize), 50);
  assert.equal('sizePrinted' in c, false);
  assert.deepEqual(c.correction, { field: 'size', printed: 300 });
});

test('Fettuccine: no Panel Error, comes back unchanged', () => {
  const p = readFixture('rich-mushroom-super-spinach-fettuccine');
  const c = correct.apply(p);
  assert.equal(c, p);
  assert.equal('correction' in c, false);
});

// --- the mismatch test: |servingKj − calcKj| > 10% of calcKj -------------------------

test('a 9% mismatch is no Panel Error', () => {
  for (const servingKj of [1090, 910]) {
    const p = synthetic({ servingKj });
    assert.equal(correct.apply(p), p);
  }
});

test('an 11% mismatch is a Panel Error', () => {
  for (const servingKj of [1110, 890]) {
    const c = correct.apply(synthetic({ servingKj }));
    assert.equal(c.correction.field, 'size');
    assert.equal(c.correction.printed, 100);
    assert.equal(c.servingKj, servingKj);
    assert.equal(c.servingSize, servingKj / 10);
  }
});

test('exactly 10% is no Panel Error', () => {
  const p = synthetic({ servingKj: 1100 });
  assert.equal(correct.apply(p), p);
});

// --- the Calories-agreement test: |servingCal × 4.184 − X| ≤ 10% of X ---------------

test('Calories agree with the calculated kJ only: kJ corrected, printed size kept', () => {
  // 239 Cal × 4.184 ≈ 1000 kJ, the calculated figure; the panel prints 3000 kJ.
  const c = correct.apply(synthetic({ servingKj: 3000, servingCal: 239 }));
  assert.deepEqual(c, {
    kind: 'ok', layout: 2, servingKj: 1000, per100Kj: 1000, servingSize: 100, unit: 'g', sizePrinted: '100', servings: 1,
    servingCal: 239, correction: { field: 'kJ', printed: 3000 },
  });
});

test('Calories agree with both figures: size worked out', () => {
  // calcKj 1000, printed 1150 (15% off). 260 Cal × 4.184 = 1087.8, within 10% of both.
  const c = correct.apply(synthetic({ servingKj: 1150, servingCal: 260 }));
  assert.equal(c.servingKj, 1150);
  assert.equal(c.servingSize, 115);
  assert.deepEqual(c.correction, { field: 'size', printed: 100 });
});

test('Calories agree with neither figure: size worked out', () => {
  // calcKj 1000, printed 3000; 2000 Cal × 4.184 = 8368 kJ agrees with neither.
  const c = correct.apply(synthetic({ servingKj: 3000, servingCal: 2000 }));
  assert.equal(c.servingKj, 3000);
  assert.equal(c.servingSize, 300);
  assert.deepEqual(c.correction, { field: 'size', printed: 100 });
});

test('Calories agreement is within 10%, inclusive', () => {
  // calcKj 1000. 1100 kJ of Calories is exactly 10% off → agrees; just over → does not.
  const agrees = correct.apply(synthetic({ servingKj: 3000, servingCal: 1100 / 4.184 }));
  assert.equal(agrees.correction.field, 'kJ');
  const disagrees = correct.apply(synthetic({ servingKj: 3000, servingCal: 1101 / 4.184 }));
  assert.equal(disagrees.correction.field, 'size');
});

// --- no check, pass-through, bounds and purity ---------------------------------------

test('per100Kj 0: no check', () => {
  const p = synthetic({ per100Kj: 0, servingKj: 500 });
  assert.equal(correct.apply(p), p);
});

test("'none' and 'unreadable' pass through", () => {
  for (const kind of ['none', 'unreadable']) {
    const r = Object.freeze({ kind });
    assert.equal(correct.apply(r), r);
  }
});

test('a correction outside the sanity bounds is unreadable', () => {
  // Worked-out size 0 g (printed 0 kJ, no Calories).
  assert.deepEqual(correct.apply(synthetic({ servingKj: 0 })), { kind: 'unreadable' });
  // Worked-out size 2,500 g.
  assert.deepEqual(correct.apply(synthetic({ servingKj: 2500, per100Kj: 100 })), { kind: 'unreadable' });
  // Calculated kJ 3,800 × 400 / 100 = 15,200 kJ, above 10,000.
  assert.deepEqual(
    correct.apply(synthetic({ servingKj: 1000, per100Kj: 3800, servingSize: 400, servingCal: 15200 / 4.184 })),
    { kind: 'unreadable' },
  );
});

test('does not change its input', () => {
  // synthetic() deep-freezes, so a write would throw in strict mode; check values too.
  const p = synthetic({ servingKj: 3000, servingCal: 239 });
  const before = JSON.stringify(p);
  correct.apply(p);
  assert.equal(JSON.stringify(p), before);
});
