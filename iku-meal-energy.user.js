// ==UserScript==
// @name         IKU Meal Energy
// @namespace    iku-meal-energy
// @version      1.0.1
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
      String.raw`\s*Average\s*Quantit\w*\s*per\s*serving\s*Average\s*Quantit\w*\s*per\s*100\s*(?<per100Unit>g|ml)`),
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
      // A layout-1 Serving Size may have no unit: it is then in the per-100 column's unit.
      unit: (g.unit || g.per100Unit || 'g').toLowerCase() === 'ml' ? 'mL' : 'g',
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
// create({storage, now}) → {get(handle), set(handle, result), clearCache()}.
// storage is {get(key), set(key, value), delete(key), keys()}: a Map in tests, the GM_*
// functions in main. One key per product, "kj:<handle>" → {v, at, result}, so two tabs
// never overwrite each other's results. An entry is a hit while it is under 7 days old
// and has this CACHE_VERSION; bump CACHE_VERSION whenever panel or correct changes.
const cache = (() => {
  const CACHE_VERSION = 2;
  const PREFIX = 'kj:';
  const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

  function create({ storage, now }) {
    function get(handle) {
      const entry = storage.get(PREFIX + handle);
      if (!entry || typeof entry !== 'object' || entry.v !== CACHE_VERSION || !entry.result) return undefined;
      const age = now() - entry.at;
      return age >= 0 && age < MAX_AGE_MS ? entry.result : undefined;
    }
    function set(handle, result) {
      storage.set(PREFIX + handle, { v: CACHE_VERSION, at: now(), result });
    }
    function clearCache() {
      for (const key of [...storage.keys()]) if (key.startsWith(PREFIX)) storage.delete(key);
    }
    return { get, set, clearCache };
  }

  return { CACHE_VERSION, PREFIX, MAX_AGE_MS, create };
})();

// ---------------------------------------------------------------------------
// loader: product-page request queue, dedupe, 429 retry, identity check (M4)
// ---------------------------------------------------------------------------
// createLoader({fetch, origin, parseHtml, cache, sleep, limit}) → {load(handle)}.
// load resolves (never rejects) to a corrected panel result or {kind: 'failed', reason}.
// A cached handle makes no request; a handle already in flight shares its promise; at
// most `limit` requests run at once (a 429's wait keeps its slot). A response counts only
// if it is 2xx, its url is this origin's /products/<handle>, and the page's canonical link
// path is /products/<handle>. Results from such a page are cached; failures never are.
const loader = (() => {
  const HANDLE = /^[a-z0-9][a-z0-9-]*$/i;
  const RETRY_CAP_MS = 10000;
  const RETRY_DEFAULT_MS = 2000;
  const NOT_PRODUCT = 'Not a product page';
  const RATE_LIMITED = 'Site is rate-limiting (429)';
  const NETWORK = "Product page didn't load (network error)";

  const failed = (reason) => ({ kind: 'failed', reason });

  function retryDelay(headers) {
    const value = headers && typeof headers.get === 'function' ? headers.get('Retry-After') : null;
    if (value === null || value === undefined || !/^\s*\d+\s*$/.test(value)) return RETRY_DEFAULT_MS;
    return Math.min(Number(value) * 1000, RETRY_CAP_MS);
  }

  function pathOf(href, base) {
    try {
      return new URL(href, base);
    } catch {
      return null;
    }
  }

  function createLoader({ fetch, origin, parseHtml, cache, sleep, limit = 4 }) {
    const inFlight = new Map();
    // Load failures are never stored, but are kept for the life of the page: a Card the site
    // re-renders (Add to cart, +/-) must not fetch a failed page again, least of all under a
    // 429. The next visit tries again (PLAN § 2, What gets cached).
    const failures = new Map();
    const waiting = [];
    let running = 0;

    function schedule(task) {
      return new Promise((resolve) => {
        waiting.push(() => task().then(resolve));
        next();
      });
    }
    function next() {
      while (running < limit && waiting.length > 0) {
        const start = waiting.shift();
        running += 1;
        start().finally(() => {
          running -= 1;
          next();
        });
      }
    }

    async function request(url) {
      let response = await fetch(url);
      if (response.status === 429) {
        await sleep(retryDelay(response.headers));
        response = await fetch(url);
        if (response.status === 429) return { failure: RATE_LIMITED };
      }
      return { response };
    }

    async function fetchProduct(handle) {
      const path = '/products/' + handle;
      const url = new URL(path, origin).href;
      let response;
      try {
        const outcome = await request(url);
        if (outcome.failure) return { result: failed(outcome.failure) };
        response = outcome.response;
      } catch {
        return { result: failed(NETWORK) };
      }
      if (!(response.status >= 200 && response.status < 300)) {
        return { result: failed(`Product page didn't load (HTTP ${response.status})`) };
      }
      const landed = pathOf(response.url, origin);
      if (!landed || landed.origin !== new URL(origin).origin || landed.pathname !== path) {
        return { result: failed(NOT_PRODUCT) };
      }
      let text;
      try {
        text = await response.text();
      } catch {
        return { result: failed(NETWORK) };
      }
      try {
        const doc = parseHtml(text);
        const canonical = doc.querySelector('link[rel="canonical"]');
        const named = canonical && pathOf(canonical.getAttribute('href'), origin);
        if (!named || named.pathname !== path) return { result: failed(NOT_PRODUCT) };
        return { result: correct.apply(panel.read(doc)), cacheable: true };
      } catch {
        return { result: failed("Couldn't read the product page") };
      }
    }

    function load(handle) {
      if (typeof handle !== 'string' || !HANDLE.test(handle)) return Promise.resolve(failed(NOT_PRODUCT));
      // Storage that throws (full, or the extension was reloaded) is a miss and a failed save:
      // the result still shows, and the handle never stays in flight.
      let cached;
      try {
        cached = cache.get(handle);
      } catch {
        cached = undefined;
      }
      if (cached) return Promise.resolve(cached);
      if (failures.has(handle)) return Promise.resolve(failures.get(handle));
      if (inFlight.has(handle)) return inFlight.get(handle);
      const promise = schedule(() => fetchProduct(handle)).then(({ result, cacheable }) => {
        inFlight.delete(handle);
        if (!cacheable) {
          failures.set(handle, result);
        } else {
          try {
            cache.set(handle, result);
          } catch {
            // Not saved: shown anyway, and fetched again next time.
          }
        }
        return result;
      });
      inFlight.set(handle, promise);
      return promise;
    }

    return { load };
  }

  return { createLoader, retryDelay };
})();

// ---------------------------------------------------------------------------
// cards: find Cards, add the Energy Pill, move Site Badges (M5-M7, ADR 0003)
// ---------------------------------------------------------------------------
// create({load}) → {process(card), ensureStyle(doc), onMutations(records)}. A Card is
// div.byp-card.product-card; search-result rows (div.product-card--list) are not Cards. The
// pill is span.byp-badge.ikue-pill, first in the card's .byp-card__badges (created as
// div.byp-card__badges.ikue-badges when the card has none), with one span.ikue-pill__line
// per line and the tooltip in its title. process shows "… kJ" only while a card has no
// pill yet, then the loaded result. Every write compares first, so processing a card that
// is already right makes no DOM mutations (P6). Elements come from card.ownerDocument.
// onMutations processes each Card a batch of MutationRecords added or changed, once, and
// ignores our own writes (PLAN §2): records inside the pill, attribute records on
// .ikue-bottom, and records that only add our pill or containers. OBSERVE is what main
// passes to observe(document.body, …).
// moveBadge(card) (ADR 0003), also run by process: every Site Badge (.byp-badge that is not
// the pill) goes into div.ikue-bottom, the last child of .byp-card__media, after the Diet
// Label (span.byp-card__diet), and "Best Seller"/"Air Fryer" become "Top"/"Air-fry". With no
// Diet Label the row also has ikue-bottom--solo. A card with no Site Badge gets no row: if it
// had one, its Diet Label goes back where it was, and the row goes once it is empty.
const cards = (() => {
  const CARD = 'div.byp-card.product-card';
  // Tabs, filters and sort hide or move the same Card elements (checked live, M6), so the
  // observer only has to catch Cards that are added or rebuilt (childList), and text edited in
  // place (characterData: a moved Site Badge set back to "Best Seller" through its text node,
  // P9). Not attributes: the site's wishlist widget rewrites hundreds of them on every click.
  const OBSERVE = { childList: true, characterData: true, subtree: true };
  const OURS = '.ikue-pill, .ikue-badges, .ikue-bottom';
  const PILL_CLASS = 'byp-badge ikue-pill';
  const LINE_CLASS = 'ikue-pill__line';
  const STYLE_ID = 'ikue-style';
  const BOTTOM_CLASS = 'ikue-bottom';
  const SOLO_CLASS = 'ikue-bottom ikue-bottom--solo';
  // Deliberately shorter than the site's names, so a badge and "Protein Rich" fit side by
  // side on a narrow card (ADR 0003). Don't "fix" them back.
  const RENAME = { 'Best Seller': 'Top', 'Air Fryer': 'Air-fry' };
  // Only what the site's .byp-badge doesn't do: stack the two lines, let a long line wrap
  // inside the pill instead of running under the heart, and give it a background. The
  // site's badge colour comes from modifier classes (byp-badge--new, --best); a bare
  // .byp-badge is transparent and unreadable over the photo. White, like the Diet Label.
  // The site sets pointer-events: none on .byp-card__badges, which would stop the mouse
  // reaching the pill and so hide its title tooltip: the pill turns them back on.
  // Font, text colour, border, radius and padding stay the site's own (D1). The site's
  // .byp-card__badges already stops 50 px short of the right edge, clear of the heart; the
  // pill's max-width keeps it inside that box (D5).
  // The bottom row takes the Diet Label's place (the site's left 11px, bottom 16px; 8px and
  // 12px below 768 px). wrap-reverse with the Diet Label first: side by side when both fit,
  // otherwise the badge wraps onto a line above it, at the left (D3). In wrap-reverse,
  // flex-end is the top of a line, so the two labels share a top (G7). The gap is 4px, not the
  // site's 8px: "Protein Rich" + "Air-fry" (118 + 66 px) then fit side by side on a 211 px card;
  // at 8px they stacked on the 214 px cards of a 768 px window. The row passes clicks through
  // to the image link, as the site's badge container does.
  const CSS = [
    '.byp-card__badges > .ikue-pill { white-space: normal; min-width: 0; max-width: 100%; background: #fff; pointer-events: auto; cursor: default; }',
    '.ikue-pill > .ikue-pill__line { display: block; }',
    '.byp-card__media > .ikue-bottom { position: absolute; left: 11px; right: 11px; bottom: 16px; z-index: 2; display: flex; flex-wrap: wrap-reverse; justify-content: space-between; align-items: flex-end; gap: 4px; pointer-events: none; }',
    '.byp-card__media > .ikue-bottom--solo { justify-content: flex-end; }',
    '.ikue-bottom > .byp-card__diet { position: static; max-width: 100%; }',
    '@media (max-width: 767px) { .byp-card__media > .ikue-bottom { left: 8px; right: 8px; bottom: 12px; } }',
  ].join('\n');

  const handleOf = (card) => {
    const link = card.querySelector('a.byp-card__image-link[data-handle]');
    return link ? link.getAttribute('data-handle') : null;
  };

  function container(card) {
    const existing = card.querySelector('.byp-card__badges');
    if (existing) return existing;
    const media = card.querySelector('.byp-card__media');
    if (!media) return null;
    const created = card.ownerDocument.createElement('div');
    created.className = 'byp-card__badges ikue-badges';
    media.insertBefore(created, media.firstChild);
    return created;
  }

  function sameLines(pill, lines) {
    const children = pill.children;
    if (children.length !== lines.length || pill.childNodes.length !== lines.length) return false;
    return lines.every((text, i) => children[i].className === LINE_CLASS && children[i].textContent === text);
  }

  function render(card, view) {
    const existing = card.querySelector('.ikue-pill');
    if (!view) {
      if (!existing) return;
      const box = existing.parentNode;
      existing.remove();
      if (box && box.classList.contains('ikue-badges') && !box.firstChild) box.remove();
      return;
    }
    const box = container(card);
    if (!box) return;
    let pill = existing;
    if (!pill) {
      pill = card.ownerDocument.createElement('span');
      pill.className = PILL_CLASS;
    } else if (pill.className !== PILL_CLASS) {
      pill.className = PILL_CLASS;
    }
    if (pill.parentNode !== box || box.firstChild !== pill) box.insertBefore(pill, box.firstChild);

    const lines = view.line2 === undefined ? [view.line1] : [view.line1, view.line2];
    if (!sameLines(pill, lines)) {
      while (pill.firstChild) pill.removeChild(pill.firstChild);
      for (const text of lines) {
        const line = card.ownerDocument.createElement('span');
        line.className = LINE_CLASS;
        line.textContent = text;
        pill.appendChild(line);
      }
    }
    if (view.tooltip) {
      if (pill.getAttribute('title') !== view.tooltip) pill.setAttribute('title', view.tooltip);
    } else if (pill.hasAttribute('title')) {
      pill.removeAttribute('title');
    }
  }

  // Renames the text node that holds a site name, so anything else in the badge (an icon,
  // an inner element) stays.
  function rename(badge) {
    for (const node of badge.childNodes) {
      if (node.nodeType !== 3) continue;
      const text = node.data.trim();
      const name = RENAME[text];
      if (name) node.data = node.data.replace(text, name);
    }
  }

  // No Site Badge left: the Diet Label goes back to the site's place (just before the row,
  // where it was), and the row goes once it is empty. Anything the site put in it stays.
  function unmove(media, row, diets) {
    for (const diet of diets) if (diet.parentNode === row) media.insertBefore(diet, row);
    if (!row.firstChild) row.remove();
  }

  // Moves only what isn't in place yet and renames only a site name, so a card that is
  // already right gets no DOM writes (P6). Elements the site adds to our row stay put.
  function moveBadge(card) {
    const media = card.querySelector('.byp-card__media');
    if (!media) return;
    const badges = [...media.querySelectorAll('.byp-badge:not(.ikue-pill)')];
    let row = [...media.children].find((el) => el.classList.contains(BOTTOM_CLASS)) || null;
    const diets = [...media.querySelectorAll('.byp-card__diet')];
    if (badges.length === 0) {
      if (row) unmove(media, row, diets);
      return;
    }
    const want = [...diets, ...badges];
    if (!row) {
      row = card.ownerDocument.createElement('div');
      row.className = diets.length ? BOTTOM_CLASS : SOLO_CLASS;
      for (const el of want) row.appendChild(el);
      media.appendChild(row);
    } else {
      const className = diets.length ? BOTTOM_CLASS : SOLO_CLASS;
      if (row.className !== className) row.className = className;
      const inRow = [...row.children].filter((el) => want.includes(el));
      if (inRow.length !== want.length || want.some((el, i) => inRow[i] !== el)) {
        for (const el of want) row.appendChild(el);
      }
    }
    for (const badge of badges) rename(badge);
  }

  function create({ load }) {
    // The handle each card last showed a result for. A card whose result is 'none' has no
    // pill, and must not get "… kJ" again on the next pass: inserting and removing it would
    // be mutations, the observer would see them, and process the card again, for ever.
    const shown = new WeakMap();

    function process(card) {
      moveBadge(card);
      const handle = handleOf(card);
      if (!handle) return Promise.resolve();
      // "… kJ" for a Card with nothing shown yet, and for one the site has pointed at another
      // product, so the old product's figures don't stay on it while the new one loads.
      const was = shown.get(card);
      if (was !== handle && (was !== undefined || !card.querySelector('.ikue-pill'))) {
        render(card, format.pill({ kind: 'loading' }));
      }
      return Promise.resolve(load(handle)).then((state) => {
        // The site may have pointed this card at another product while we loaded.
        if (handleOf(card) !== handle) return;
        render(card, format.pill(state));
        shown.set(card, handle);
      });
    }

    const isElement = (node) => node && node.nodeType === 1;
    const elementOf = (node) => (isElement(node) ? node : node && node.parentNode);
    const inPill = (node) => {
      const el = elementOf(node);
      return Boolean(el && el.closest && el.closest('.ikue-pill'));
    };
    const ours = (node) => isElement(node) && node.matches(OURS);

    function cardsIn(record, found) {
      if (inPill(record.target)) return;
      if (record.type === 'attributes' && isElement(record.target) && record.target.matches('.ikue-bottom')) return;
      const added = [...(record.addedNodes || [])];
      if (record.type === 'childList' && added.length > 0 && added.every(ours) && !(record.removedNodes || []).length) return;
      const target = elementOf(record.target);
      const around = target && target.closest ? target.closest(CARD) : null;
      if (around) found.add(around);
      for (const node of added) {
        if (!isElement(node) || inPill(node)) continue;
        if (node.matches(CARD)) found.add(node);
        else if (node.closest(CARD)) found.add(node.closest(CARD));
        for (const card of node.querySelectorAll(CARD)) found.add(card);
      }
    }

    function onMutations(records) {
      const found = new Set();
      for (const record of records) cardsIn(record, found);
      return Promise.all([...found].map(process));
    }

    function ensureStyle(doc) {
      if (doc.getElementById(STYLE_ID)) return;
      const style = doc.createElement('style');
      style.id = STYLE_ID;
      style.textContent = CSS;
      (doc.head || doc.documentElement).appendChild(style);
    }

    return { process, ensureStyle, onMutations };
  }

  return { CARD, OBSERVE, create, moveBadge };
})();

// ---------------------------------------------------------------------------
// main: wire the sections to browser globals (M5), and keep up with the page (M6)
// ---------------------------------------------------------------------------
function main() {
  const storage = {
    get: (key) => GM_getValue(key),
    set: (key, value) => GM_setValue(key, value),
    delete: (key) => GM_deleteValue(key),
    keys: () => GM_listValues(),
  };
  const store = cache.create({ storage, now: () => Date.now() });
  const { load } = loader.createLoader({
    // Called as a plain function: an unbound window.fetch throws "Illegal invocation".
    fetch: (url) => fetch(url),
    origin: location.origin,
    parseHtml: (html) => new DOMParser().parseFromString(html, 'text/html'),
    cache: store,
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  });
  GM_registerMenuCommand('Clear kJ cache', () => store.clearCache());

  const view = cards.create({ load });
  view.ensureStyle(document);
  for (const card of document.querySelectorAll(cards.CARD)) view.process(card);
  new MutationObserver((records) => view.onMutations(records)).observe(document.body, cards.OBSERVE);
}

// ---------------------------------------------------------------------------
// Export guard (PLAN §2): start only inside a userscript manager; Node gets
// the sections. Keep this last.
// ---------------------------------------------------------------------------
if (typeof GM_info !== 'undefined') main();
else if (typeof module === 'object' && module.exports) module.exports = { panel, correct, format, cache, loader, cards };
