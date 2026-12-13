// M3: format.pill(state) on synthetic states (PLAN §4 strings and number rules, ADR 0002).
// Rows: A4 (text), A5 (text), B1, B4 (decimal kJ), B5, G5 (unrecognised → ? kJ).
// Every case runs twice: as is, and with Intl.NumberFormat and toLocaleString wrapped to
// throw unless given the locale 'en-AU', so the separator never depends on the runner.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { format } = createRequire(import.meta.url)('../iku-meal-energy.user.js');

const DOT = ' · ';
const ok = (overrides) => ({
  kind: 'ok', layout: 2, servingKj: 1000, per100Kj: 1000, servingSize: 100, unit: 'g', sizePrinted: '100', servings: 1,
  ...overrides,
});

// --- en-AU-only wrapper ------------------------------------------------------------

const isEnAu = (locales) => locales === 'en-AU' || (Array.isArray(locales) && locales.length === 1 && locales[0] === 'en-AU');

function withEnAuOnly(fn) {
  const RealNumberFormat = Intl.NumberFormat;
  const realToLocaleString = Number.prototype.toLocaleString;
  function NumberFormat(locales, options) {
    if (!isEnAu(locales)) throw new Error(`Intl.NumberFormat called with locale ${JSON.stringify(locales)}`);
    return new RealNumberFormat(locales, options);
  }
  NumberFormat.supportedLocalesOf = RealNumberFormat.supportedLocalesOf;
  Intl.NumberFormat = NumberFormat;
  Number.prototype.toLocaleString = function (locales, options) {
    if (!isEnAu(locales)) throw new Error(`toLocaleString called with locale ${JSON.stringify(locales)}`);
    return realToLocaleString.call(this, locales, options);
  };
  try {
    return fn();
  } finally {
    Intl.NumberFormat = RealNumberFormat;
    Number.prototype.toLocaleString = realToLocaleString;
  }
}

const outputs = [];
// Runs `check(pill)` on format.pill(state), as is and under the en-AU-only wrapper.
function both(name, state, check) {
  test(name, () => {
    const plain = format.pill(state);
    check(plain);
    const wrapped = withEnAuOnly(() => format.pill(state));
    check(wrapped);
    assert.deepEqual(wrapped, plain);
    outputs.push(plain);
  });
}

test('the wrapper itself rejects other locales', () => {
  withEnAuOnly(() => {
    assert.throws(() => new Intl.NumberFormat('en-US'));
    assert.throws(() => new Intl.NumberFormat());
    assert.throws(() => (1234).toLocaleString());
    assert.equal(new Intl.NumberFormat('en-AU').format(1234), '1,234');
  });
});

// --- line 1 and the single-serving tooltip (B1, B3) ---------------------------------------

both('single serving: one line, tooltip is the Per serving line alone', ok({ servingKj: 2410, servingSize: 400, sizePrinted: '400' }), (p) => {
  assert.deepEqual(p, { line1: `2,410 kJ${DOT}400 g`, tooltip: `Per serving: 2,410 kJ${DOT}400 g` });
});

both('mL unit', ok({ servingKj: 483, servingSize: 200, sizePrinted: '200', unit: 'mL' }), (p) => {
  assert.equal(p.line1, `483 kJ${DOT}200 mL`);
});

both('kJ is a whole number', ok({ servingKj: 96.4, sizePrinted: '100' }), (p) => {
  assert.equal(p.line1, `96 kJ${DOT}100 g`);
});

both('a printed size of 62.5 stays 62.5 g', ok({ servingSize: 62.5, sizePrinted: '62.5' }), (p) => {
  assert.equal(p.line1, `1,000 kJ${DOT}62.5 g`);
});

both('a printed size keeps its printed decimals and gets a separator', ok({ servingSize: 1250, sizePrinted: '1250.0' }), (p) => {
  assert.equal(p.line1, `1,000 kJ${DOT}1,250.0 g`);
});

both('a worked-out size is rounded to a whole g/mL', (() => {
  const { sizePrinted, ...r } = ok({ servingSize: 123.6, unit: 'mL', correction: { field: 'size', printed: 300 } });
  return r;
})(), (p) => {
  assert.equal(p.line1, `1,000 kJ${DOT}124 mL`);
  assert.equal(p.tooltip.split('\n').at(-1), 'Corrected: panel says 300 mL per serving');
});

// --- line 2 and the Whole pack line (B2, B3, B4) ------------------------------------------

both('more than one serving: line 2 and a Whole pack line', ok({ servingKj: 2080, servingSize: 250, sizePrinted: '250', servings: 2 }), (p) => {
  assert.deepEqual(p, {
    line1: `2,080 kJ${DOT}250 g`,
    line2: `per serving${DOT}2 servings`,
    tooltip: `Per serving: 2,080 kJ${DOT}250 g\nWhole pack: 2 servings = 4,160 kJ${DOT}500 g`,
  });
});

both('fractional servings print as given', ok({ servingKj: 59, servingSize: 40, sizePrinted: '40', servings: 12.5 }), (p) => {
  assert.equal(p.line2, `per serving${DOT}12.5 servings`);
  assert.equal(p.tooltip.split('\n')[1], `Whole pack: 12.5 servings = 738 kJ${DOT}500 g`);
});

both('decimal kJ: Pack Energy is rounded after multiplying', ok({ servingKj: 100.4, servingSize: 33.4, sizePrinted: '33.4', servings: 3 }), (p) => {
  // Rounding first would give 300 kJ and 99 g.
  assert.equal(p.line1, `100 kJ${DOT}33.4 g`);
  assert.equal(p.tooltip.split('\n')[1], `Whole pack: 3 servings = 301 kJ${DOT}100 g`);
});

both('exactly 1 serving: no line 2 and no Whole pack line', ok({ servings: 1 }), (p) => {
  assert.equal('line2' in p, false);
  assert.equal(p.tooltip.includes('Whole pack'), false);
});

both('less than 1 serving: no line 2', ok({ servings: 0.5 }), (p) => {
  assert.equal('line2' in p, false);
});

// --- the Corrected line (C4) ----------------------------------------------------------

both('kJ corrected: last tooltip line, after the Whole pack line', ok({ servingKj: 852, servingSize: 40, sizePrinted: '40', servings: 3, correction: { field: 'kJ', printed: 2852 } }), (p) => {
  assert.deepEqual(p.tooltip.split('\n'), [
    `Per serving: 852 kJ${DOT}40 g`,
    `Whole pack: 3 servings = 2,556 kJ${DOT}120 g`,
    'Corrected: panel says 2,852 kJ per serving',
  ]);
});

both('a corrected decimal kJ is shown whole', ok({ correction: { field: 'kJ', printed: 2851.6 } }), (p) => {
  assert.equal(p.tooltip.split('\n').at(-1), 'Corrected: panel says 2,852 kJ per serving');
});

both('a corrected printed size of 62.5 shows as printed', ok({ servingSize: 40, correction: { field: 'size', printed: 62.5 } }), (p) => {
  assert.equal(p.tooltip.split('\n').at(-1), 'Corrected: panel says 62.5 g per serving');
});

// --- states (A4, A5) ------------------------------------------------------------------

both('loading', { kind: 'loading' }, (p) => {
  assert.deepEqual(p, { line1: '… kJ', tooltip: '' });
});

both('unrecognised panel → ? kJ', { kind: 'unreadable' }, (p) => {
  assert.deepEqual(p, { line1: '? kJ', tooltip: "Couldn't read the nutrition panel" });
});

both('load failure → ? kJ with the reason', { kind: 'failed', reason: 'Site is rate-limiting (429)' }, (p) => {
  assert.deepEqual(p, { line1: '? kJ', tooltip: 'Site is rate-limiting (429)' });
});

test('no panel → no pill', () => {
  assert.equal(format.pill({ kind: 'none' }), null);
});

test('an unknown kind throws', () => {
  assert.throws(() => format.pill({ kind: 'mystery' }), TypeError);
});

// --- no Calories anywhere (B5) -----------------------------------------------------------

test('no output mentions Calories', () => {
  // Every case above with Calories on its input still shows none.
  const withCal = format.pill(ok({ servingCal: 239, servings: 2, correction: { field: 'kJ', printed: 3000 } }));
  for (const p of [...outputs, withCal]) {
    for (const text of Object.values(p)) assert.doesNotMatch(text, /cal/i);
  }
  assert.ok(outputs.length >= 15);
});
