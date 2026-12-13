// ==UserScript==
// @name         IKU Meal Energy
// @namespace    iku-meal-energy
// @version      0.0.0
// @description  Adds per-serving kJ and serving size to eatiku.com.au product cards.
// @license      MIT
// @match        https://eatiku.com.au/*
// @match        https://www.eatiku.com.au/*
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_deleteValue
// @grant        GM_listValues
// @grant        GM_registerMenuCommand
// @run-at       document-idle
// @noframes
// ==/UserScript==

'use strict';

// Layout: docs/PLAN.md §2. Only `main` touches globals (document, location,
// fetch, DOMParser, setTimeout, GM_*). Every other section gets what it needs
// as arguments, so Node can test it with fakes and linkedom.

// Sanity bounds (PLAN §2), checked on the panel as read and again after a correction.
function inBounds(r) {
  const ok = (v, lo, hi, openLo = false) => Number.isFinite(v) && (openLo ? v > lo : v >= lo) && v <= hi;
  return ok(r.servingKj, 0, 10000) && ok(r.per100Kj, 0, 4000) && ok(r.servingSize, 0, 2000, true) &&
    ok(r.servings, 0, 100, true) && (r.servingCal === undefined || Number.isFinite(r.servingCal));
}

// ---------------------------------------------------------------------------
// panel: find and parse the Nutrition Panel on a product page (M1, ADR 0001)
// ---------------------------------------------------------------------------
// read(doc) → {kind: 'none'} | {kind: 'unreadable'} |
//   {kind: 'ok', layout, servingKj, per100Kj, servingSize, unit, sizePrinted, servings, servingCal?}
// The panel is everything after the "Nutrition information" heading. Its text is the
// textContent with a space between table cells and other blocks (some IKU tables put a
// number and its "kJ" in separate cells), and without <script>/<style>.
// A layout is accepted only if it accounts for every kJ figure in the panel (exactly the
// per-serving and per-100 figures) and the figures are inside the sanity bounds (PLAN §2).
const panel = (() => {
  const HEADING = /^\s*nutrition information\b/i;
  const KJ = /\d\s*kJ\b/gi;
  const BLOCK = /^(?:ADDRESS|ARTICLE|ASIDE|BLOCKQUOTE|BR|CAPTION|DD|DIV|DL|DT|FIGCAPTION|FIGURE|FOOTER|H[1-6]|HEADER|HR|LI|OL|P|SECTION|TABLE|TBODY|TD|TFOOT|TH|THEAD|TR|UL)$/;
  const SKIP = /^(?:SCRIPT|STYLE|TEMPLATE|NOSCRIPT)$/;

  const num = (name) => String.raw`(?<${name}>\d+(?:,\d{3})*(?:\.\d+)?)\.?`;
  const PER_100 = String.raw`Per\s*100\s*(?:g\s*\/\s*ml|g|ml)`;
  const FIGURES = String.raw`\s*Energy\s*${num('servingKj')}\s*kJ\s*${num('per100Kj')}\s*kJ` +
    String.raw`(?:\s*(?:Calories\s*)?${num('servingCal')}\s*Cal\s*${num('per100Cal')}\s*Cal)?`;
  const layout = (source) => new RegExp('^' + source + FIGURES, 'i');

  // The four layouts in the brief, from the panel's first cell to the Calories row (optional in all four).
  // S servings, Z serving size, E/e kJ per serving/100, C/c Cal per serving/100.
  const LAYOUTS = [
    // 1. "Servings Per Pack S Serving Size Z Average Quantities per serving Average Quantities per 100 g Energy E kJ e kJ C Cal c Cal" (Z may lack a unit)
    layout(String.raw`Servings\s*Per\s*Pack\s*:?\s*${num('servings')}\s*Serving\s*Size\s*:?\s*${num('size')}\s*(?<unit>g|ml)?` +
      String.raw`\s*Average\s*Quantit\w*\s*per\s*serving\s*Average\s*Quantit\w*\s*per\s*100\s*(?:g|ml)`),
    // 2. "S Serving Per Serving Zg Per 100g Energy EkJ ekJ Calories C Cal c Cal"
    layout(String.raw`${num('servings')}\s*Servings?\s*Per\s*Serving\s*${num('size')}\s*(?<unit>g|ml)\s*${PER_100}`),
    // 3. "Servings per pack: S Per Serving ZmL Per 100g/mL Energy EkJ ekJ"
    layout(String.raw`Servings\s*per\s*pack\s*:\s*${num('servings')}\s*Per\s*Serving\s*${num('size')}\s*(?<unit>g|ml)\s*${PER_100}`),
    // 4. "S Serving / Z mL Avg quantity Per Serving Per 100mL Energy EkJ ekJ"
    layout(String.raw`${num('servings')}\s*Servings?\s*\/\s*${num('size')}\s*(?<unit>g|ml)\s*Avg\s*quantity\s*Per\s*Serving\s*${PER_100}`),
  ];

  function textOf(node) {
    if (node.nodeType === 3) return node.data;
    if (node.nodeType !== 1 || SKIP.test(node.nodeName.toUpperCase())) return '';
    let text = '';
    for (const child of node.childNodes) text += textOf(child);
    return BLOCK.test(node.nodeName.toUpperCase()) ? ` ${text} ` : text;
  }

  const normalise = (text) => text.replace(/\s+/g, ' ').trim();
  const number = (s) => Number(s.replace(/,/g, ''));

  function figures(index, g) {
    const result = {
      kind: 'ok',
      layout: index + 1,
      servingKj: number(g.servingKj),
      per100Kj: number(g.per100Kj),
      servingSize: number(g.size),
      unit: g.unit && g.unit.toLowerCase() === 'ml' ? 'mL' : 'g',
      sizePrinted: g.size.replace(/,/g, ''),
      servings: number(g.servings),
    };
    if (g.servingCal !== undefined) result.servingCal = number(g.servingCal);
    return result;
  }

  function read(doc) {
    const root = doc.querySelector('main') || doc.body;
    if (!root) return { kind: 'none' };
    const heading = [...root.querySelectorAll('h1, h2, h3, h4, h5, h6')].find((h) => HEADING.test(h.textContent));
    if (!heading) return { kind: (textOf(root).match(KJ) ? 'unreadable' : 'none') };

    let raw = '';
    for (let node = heading.nextSibling; node; node = node.nextSibling) raw += textOf(node);
    const text = normalise(raw);
    const kjFigures = text.match(KJ) || [];
    if (kjFigures.length === 0) return { kind: 'none' };
    if (kjFigures.length !== 2) return { kind: 'unreadable' };

    for (const [index, pattern] of LAYOUTS.entries()) {
      const match = pattern.exec(text);
      if (!match) continue;
      const result = figures(index, match.groups);
      return inBounds(result) ? result : { kind: 'unreadable' };
    }
    return { kind: 'unreadable' };
  }

  return { read };
})();

// ---------------------------------------------------------------------------
// correct: detect and correct Panel Errors (M2, ADR 0004)
// ---------------------------------------------------------------------------
// apply(result) takes panel.read's result. 'none' and 'unreadable' pass through.
// An 'ok' panel without a Panel Error comes back as the same object. With one, a new
// object comes back with servingKj or servingSize replaced and
// correction: {field: 'kJ' | 'size', printed} (the figure the panel printed).
// Figures stay unrounded: format does all rounding (PLAN §2). A worked-out size has no
// sizePrinted. A correction that breaks the sanity bounds makes the panel 'unreadable'.
const correct = (() => {
  const KJ_PER_CAL = 4.184;
  const TOLERANCE = 0.10;

  const calcKjOf = (p) => p.per100Kj * p.servingSize / 100;
  const isPanelError = (p) => Math.abs(p.servingKj - calcKjOf(p)) > TOLERANCE * calcKjOf(p);
  const caloriesAgree = (servingCal, kj) => Math.abs(servingCal * KJ_PER_CAL - kj) <= TOLERANCE * kj;

  function apply(result) {
    if (result.kind !== 'ok' || result.per100Kj === 0 || result.servingSize === 0) return result;
    if (!isPanelError(result)) return result;

    const calcKj = calcKjOf(result);
    const { sizePrinted, ...rest } = result;
    const hasCal = result.servingCal !== undefined;
    const corrected = hasCal && caloriesAgree(result.servingCal, calcKj) && !caloriesAgree(result.servingCal, result.servingKj)
      ? { ...result, servingKj: calcKj, correction: { field: 'kJ', printed: result.servingKj } }
      : { ...rest, servingSize: result.servingKj * 100 / result.per100Kj, correction: { field: 'size', printed: result.servingSize } };
    return inBounds(corrected) ? corrected : { kind: 'unreadable' };
  }

  return { apply };
})();

// ---------------------------------------------------------------------------
// format: Energy Pill lines and tooltip text (M3, ADR 0002)
// ---------------------------------------------------------------------------
// pill(state) → {line1, line2?, tooltip} | null (no pill). state is a corrected panel
// result ('ok', 'unreadable', 'none'), {kind: 'loading'} or {kind: 'failed', reason}.
// Tooltip lines are joined with "\n" (the native title attribute shows them as lines).
// Number rules (PLAN §4): every number goes through Intl.NumberFormat('en-AU'), made per
// call so it never depends on the runner's locale. kJ, pack figures and worked-out sizes
// are whole numbers; pack figures are multiplied before rounding; a printed Serving Size
// keeps its printed decimals; servings and a corrected printed size show as given.
const format = (() => {
  const LOCALE = 'en-AU';
  const DOT = ' \u00b7 ';
  const UNREADABLE = "Couldn't read the nutrition panel";

  const digits = (n, min, max) =>
    new Intl.NumberFormat(LOCALE, { minimumFractionDigits: min, maximumFractionDigits: max }).format(n);
  const whole = (n) => digits(Math.round(n), 0, 0);
  const asGiven = (n) => digits(n, 0, 20);
  const asPrinted = (s) => {
    const decimals = (s.split('.')[1] || '').length;
    return digits(Number(s), decimals, decimals);
  };

  function ok(r) {
    const size = r.sizePrinted !== undefined ? asPrinted(r.sizePrinted) : whole(r.servingSize);
    const line1 = `${whole(r.servingKj)} kJ${DOT}${size} ${r.unit}`;
    const tooltip = [`Per serving: ${line1}`];
    const out = { line1 };
    if (r.servings > 1) {
      const servings = `${asGiven(r.servings)} servings`;
      out.line2 = `per serving${DOT}${servings}`;
      tooltip.push(`Whole pack: ${servings} = ${whole(r.servingKj * r.servings)} kJ${DOT}` +
        `${whole(r.servingSize * r.servings)} ${r.unit}`);
    }
    if (r.correction) {
      const printed = r.correction.field === 'kJ'
        ? `${whole(r.correction.printed)} kJ`
        : `${asGiven(r.correction.printed)} ${r.unit}`;
      tooltip.push(`Corrected: panel says ${printed} per serving`);
    }
    out.tooltip = tooltip.join('\n');
    return out;
  }

  function pill(state) {
    switch (state.kind) {
      case 'ok': return ok(state);
      case 'none': return null;
      case 'unreadable': return { line1: '? kJ', tooltip: UNREADABLE };
      case 'loading': return { line1: '\u2026 kJ', tooltip: '' };
      case 'failed': return { line1: '? kJ', tooltip: String(state.reason) };
      default: throw new TypeError(`format.pill: unknown kind ${state.kind}`);
    }
  }

  return { pill };
})();

// ---------------------------------------------------------------------------
// cache: one entry per product handle, 7 days, CACHE_VERSION (M4, ADR 0001)
// ---------------------------------------------------------------------------
const cache = {};

// ---------------------------------------------------------------------------
// loader: product-page request queue, dedupe, 429 retry, identity check (M4)
// ---------------------------------------------------------------------------
const loader = {};

// ---------------------------------------------------------------------------
// cards: find Cards, add the Energy Pill, move Site Badges (M5-M7, ADR 0003)
// ---------------------------------------------------------------------------
const cards = {};

// ---------------------------------------------------------------------------
// main: wire the sections to browser globals (M5)
// ---------------------------------------------------------------------------
function main() {}

// ---------------------------------------------------------------------------
// Export guard (PLAN §2): start only inside a userscript manager; Node gets
// the sections. Keep this last.
// ---------------------------------------------------------------------------
if (typeof GM_info !== 'undefined') main();
else if (typeof module === 'object' && module.exports) module.exports = { panel, correct, format, cache, loader, cards };
